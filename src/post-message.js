// eslint-disable-next-line no-unused-vars
import Message from './messages/message.js';

const NS = {
  ANDROID: 'bannoAndroidBridge',
  IOS: 'bannoIOSBridge',
};

/** @type {!Object<string, string>} */
const TRANSPORTS = {
  PORT: 'port',
  ANDROID: 'android',
  IOS: 'ios',
  PARENT: 'parent',
};

// Android will pass us a port that we should use to send messages
let port;
/** @type {!Array<function():void>} */
let portWaiters = [];
function portListener(event) {
  if (event.ports && event.ports[0]) {
    [port] = event.ports;
    window.removeEventListener('message', portListener);
    const waiters = portWaiters;
    portWaiters = [];
    waiters.forEach(callback => callback());
  }
}
window.addEventListener('message', portListener);

/**
 * call back once Android has passed us its port (immediately if it already has).
 * @param {function():void} callback
 * @return {function():void} cancels the wait
 */
function onPortReady(callback) {
  if (port) {
    callback();
    return () => {};
  }
  portWaiters.push(callback);
  return () => {
    portWaiters = portWaiters.filter(cb => cb !== callback);
  };
}

/**
 * which route postUniversalMessage will use right now, or null if none.
 * @return {?string} a TRANSPORTS value
 */
function getTransport() {
  if (port) {
    return TRANSPORTS.PORT;
  }
  if (window[NS.ANDROID] && window[NS.ANDROID].postMessage) {
    return TRANSPORTS.ANDROID;
  }
  // @ts-ignore
  if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers[NS.IOS]) {
    return TRANSPORTS.IOS;
  }
  if (window.parent !== window) {
    return TRANSPORTS.PARENT;
  }
  return null;
}

/**
 * post a message to the host application
 * @param {Message} message
 * @return {boolean} message sent flag
 */
function postUniversalMessage(message) {
  // if modern Android, we should have a port.
  // if legacy Android, we should have a 'bannoAndroidBridge' namespace.
  // if iOS, we should have a webkit.messageHandlers.bannoIOSBridge namespace.
  // for browsers, use regular postMessage.
  switch (getTransport()) {
    case TRANSPORTS.PORT:
      port.postMessage(JSON.stringify(message));
      break;
    case TRANSPORTS.ANDROID:
      window[NS.ANDROID].postMessage(JSON.stringify(message));
      break;
    case TRANSPORTS.IOS:
      // @ts-ignore
      window.webkit.messageHandlers[NS.IOS].postMessage(message);
      break;
    case TRANSPORTS.PARENT:
      window.parent.postMessage(message, '*');
      break;
    default:
      return false;
  }
  return true;
}

/**
 * post a message that expects a return response. host must attach id to response.
 * @param {Message} message
 * @param {number} [wait=1000] - time in ms to wait for a response
 * @return {Promise<Message>}
 */
function postAsyncMessage(message, wait = 1000) {
  return new Promise((resolve, reject) => {
    const id = String(Math.random() * 100000);
    const timeout = setTimeout(() => {
      reject(message);
    }, wait);
    const responder = event => {
      if (event.data.id === id) {
        clearTimeout(timeout);
        resolve(event.data);
        window.removeEventListener('message', responder);
      }
    };
    window.addEventListener('message', responder);
    postUniversalMessage(/** @type {!Message} */ ({ id, ...message }));
  });
}

export { postUniversalMessage, postAsyncMessage, getTransport, onPortReady, TRANSPORTS };
