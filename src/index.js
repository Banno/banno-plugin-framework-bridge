import { postUniversalMessage, getTransport, onPortReady, TRANSPORTS } from './post-message.js';
import ClickLink from './messages/click-link.js';
import RequestResize from './messages/request-resize.js';
import enableRouter from './router.js';
import Message from './messages/message.js';
import {
  QueryWalletProvisioning,
  RequestWalletProvisioning,
} from './messages/wallet-provisioning.js';

const MESSAGES = {
  REQUEST_CLOSE: 'request-close',
  REQUEST_SYNC: 'request-sync',
  REQUEST_REFRESH: 'request-refresh',
  PING: 'ping',
  READY: 'ready',
};

/**
 * request that the frame is closed
 */
function requestClose() {
  postUniversalMessage(new Message(MESSAGES.REQUEST_CLOSE));
}

/**
 * request that the host perform a sync
 */
function requestSync() {
  postUniversalMessage(new Message(MESSAGES.REQUEST_SYNC));
}

/**
 * request that the host perform a refresh of the component
 */
function requestRefresh() {
  postUniversalMessage(new Message(MESSAGES.REQUEST_REFRESH));
}

/**
 * ping the host. In Online, triggers the activity monitor.
 */
function ping() {
  postUniversalMessage(new Message(MESSAGES.PING));
}

/**
 * request that the host perform a resize
 * @param {number} height
 */

function requestResize(height) {
  postUniversalMessage(new RequestResize(height));
}

/**
 * tell the host we're "ready". Typically used to allow the host to handle an initial loading screen.
 */
function ready() {
  postUniversalMessage(new Message(MESSAGES.READY));
}

/** window event the host dispatches with the reply to a wallet provisioning query */
const WALLET_PROVISIONING_EVENT = 'banno-wallet-provisioning';
const WALLET_PROVISIONING_QUERY_TIMEOUT_MS = 5000;

/** @type {!Object<string, string>} */
const WALLET_PROVISIONING_STATUS = {
  ELIGIBLE: 'eligible',
  ALREADY_ADDED: 'alreadyAdded',
  UNAVAILABLE: 'unavailable',
};

/**
 * whether we're in an Android webview, which may not have passed us its port yet
 * @return {boolean}
 */
function isAndroidWebview() {
  const ua = navigator.userAgent;
  return /Android/.test(ua) && ua.indexOf('wv') > -1;
}

/**
 * (Alpha) ask the host whether a card can be added to Apple/Google Wallet.
 * Only the mobile apps can answer. In an iframe (Banno Online) or a plain browser this
 * resolves "unavailable" straight away. In an Android webview it first waits for the app's
 * port. Older apps ignore unknown messages, so no reply within the timeout means "unavailable".
 * @param {{bannoCardId: string, institutionId: string, correlationId: string}} card
 * @param {number=} timeout - ms to wait for the host to reply, including any wait for the port
 * @return {!Promise<string>} "eligible" | "alreadyAdded" | "unavailable"
 */
function queryWalletProvisioning(card, timeout = WALLET_PROVISIONING_QUERY_TIMEOUT_MS) {
  return new Promise(resolve => {
    let timer;
    let cancelPortWait = () => {};
    const onReply = e => {
      const { detail } = /** @type {!CustomEvent} */ (e);
      if (!detail || detail.correlationId !== card.correlationId) {
        return;
      }
      const known = Object.keys(WALLET_PROVISIONING_STATUS).some(
        key => WALLET_PROVISIONING_STATUS[key] === detail.status,
      );
      // eslint-disable-next-line no-use-before-define
      finish(known ? detail.status : WALLET_PROVISIONING_STATUS.UNAVAILABLE);
    };
    const finish = status => {
      clearTimeout(timer);
      cancelPortWait();
      window.removeEventListener(WALLET_PROVISIONING_EVENT, onReply);
      resolve(status);
    };
    const send = () => {
      if (!postUniversalMessage(new QueryWalletProvisioning(card))) {
        finish(WALLET_PROVISIONING_STATUS.UNAVAILABLE);
      }
    };

    const transport = getTransport();
    if (transport === null && isAndroidWebview()) {
      window.addEventListener(WALLET_PROVISIONING_EVENT, onReply);
      timer = setTimeout(() => finish(WALLET_PROVISIONING_STATUS.UNAVAILABLE), timeout);
      cancelPortWait = onPortReady(send);
    } else if (transport === null || transport === TRANSPORTS.PARENT) {
      // no mobile app to answer: a plain browser, or an iframe in Banno Online
      resolve(WALLET_PROVISIONING_STATUS.UNAVAILABLE);
    } else {
      window.addEventListener(WALLET_PROVISIONING_EVENT, onReply);
      timer = setTimeout(() => finish(WALLET_PROVISIONING_STATUS.UNAVAILABLE), timeout);
      send();
    }
  });
}

/**
 * (Alpha) ask the host to start native wallet provisioning. The host closes the web view
 * and shows its own screens, so there is no reply.
 * Not sent from an iframe (Banno Online), which has no mobile app to handle it.
 * @param {{bannoCardId: string, institutionId: string, correlationId: string}} card
 * @return {boolean} message sent flag
 */
function requestWalletProvisioning(card) {
  const transport = getTransport();
  if (transport === null || transport === TRANSPORTS.PARENT) {
    return false;
  }
  return postUniversalMessage(new RequestWalletProvisioning(card));
}

/**
 * handle clicking internal route hrefs
 * @param {Event} e
 */
function handleClick(e) {
  const event = /** @type {!CustomEvent} */ (e);
  event.detail.originalEvent.preventDefault();
  postUniversalMessage(new ClickLink(event.detail.href));
}

// we should only add these listeners if we are running in an iframe (Online)
// eslint-disable-next-line no-restricted-globals
if (window !== top) {
  document.addEventListener('click-link', handleClick, false);
  // listen for user activity and ping host for session keep-alive in Online
  const onActivity_ = () => {
    ping();
  };

  const onFocus_ = () => {
    if (document.hidden === false) {
      ping();
    }
  };
  document.addEventListener('mousedown', onActivity_, { passive: true });
  document.addEventListener('keydown', onActivity_, { passive: true });
  document.addEventListener('visibilitychange', onFocus_, { passive: true });
}

/** just enough event dispatcher. EventTarget isn't widely supported enough (safari and IE11) */
class EventDispatcher {
  constructor() {
    this.listeners = {};
  }

  /**
   * @param {!string} eventName
   * @param {function(Event?):void} callback
   */
  addEventListener(eventName, callback) {
    this.listeners[eventName] = this.listeners[eventName]
      ? this.listeners[eventName].concat([callback])
      : [callback];
  }

  /**
   * @param {!string} eventName
   * @param {function(Event?):void} callback
   */
  removeEventListener(eventName, callback) {
    this.listeners[eventName] = this.listeners[eventName].filter(cb => cb !== callback);
  }

  /**
   *
   * @param {Event} event
   * @return {boolean}
   */
  dispatchEvent(event) {
    const { type } = event;
    // does NOT handle stopPropagation/stopImmediatePropagation
    (this.listeners[type] || []).forEach(listener => listener(event));
    return !event.defaultPrevented;
  }
}

/** @type {EventDispatcher} */
const host = new EventDispatcher();

/** @type {!Object<string, string>} */
const HOST_EVENTS = {
  HISTORY_BACK: 'history-back',
  HISTORY_FORWARD: 'history-forward',
};

// listen for messages from our host and relay as events
window.addEventListener('message', event => {
  host.dispatchEvent(new CustomEvent(event.data.type, { detail: event.data.data }));
});

export {
  requestClose,
  requestSync,
  requestResize,
  requestRefresh,
  postUniversalMessage,
  ping,
  ready,
  host,
  HOST_EVENTS,
  enableRouter,
  queryWalletProvisioning,
  requestWalletProvisioning,
  WALLET_PROVISIONING_STATUS,
};
