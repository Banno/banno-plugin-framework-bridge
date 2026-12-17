# @jack-henry/banno-plugin-framework-bridge

A javascript module to interface between a Banno Plugin webview and the host application.

## NOTE:

Some of this module's features are in an [Alpha](https://en.wikipedia.org/wiki/Software_release_life_cycle#Alpha) phase of development.

An `(Alpha)` annotation by a feature name means that the feature has not been verified to function across all of Banno's consumer apps:
- `Banno Online`
- `Banno Mobile (Android)`
- `Banno Mobile (iOS)`

## Routing

The app contains a small router to automatically convert html `<a>` tag clicks into app `click-link` events.

To enable the router, add the following code:

```html
<script type="module">
  import {enableRouter} from '/js/banno-plugin-framework-bridge.js';
  enableRouter();
</script>
```

Anchor tags will be automatically converted.

An anchor without a `target` attribute will be treated normally. The link will target the same frame and not message the host app.
```html
<a href="/some-link">Normal link - will target the same frame</a>
```

An anchor with a `target="_top"` attribute will be intercepted and converted into an internal app deep link. This can be used to open a full screen web view with more plugin content.
```html
<a href="/deep-link" target="_top">App deep link - internal</a>
```

An anchor with a `target="_blank"` attribute will be intercepted and converted into an external app link. In Banno Online, the link will open in a new tab where on Banno Mobile, the link will open in an embedded web browser. Since the internal web view and embedded browser do not share cookie storage, in Mobile, the user will be un-authenticated.
```html
<a href="/external-link" target="_blank">App external link</a>
```

## Host events (Alpha)

Host applications can send the web-app the following events:

`history-back` - 'back' navigation occured.

`history-forward` - 'forward' navigation occured.

## App events (Alpha)

The web app can dispatch the following events up to the host application:

`click-link` - `{href: 'https://target', external:boolean}` - A routeable link was clicked within the app. If external is true, link will be opened in a new tab window in Banno Online or an external browser on Banno Mobile.

`ping` - Occurs periodically to prevent the host app from timing out due to inactivity.

`ready` - The web app has finished loading it's assets and initial data. Used for hiding native loading indicators.

`request-close` - The web app would like to be closed. Not valid in all browsing contexts.

`request-resize` - The web app has been resized and is reporting it's new height.

`request-sync` - The web app needs the host to perform a sync.

## Wallet provisioning (Alpha)

Lets a plugin add a card to Apple Wallet or Google Wallet through the Banno mobile app.

```js
import {
  queryWalletProvisioning,
  requestWalletProvisioning,
  WALLET_PROVISIONING_STATUS,
} from '@jack-henry/banno-plugin-framework-bridge';

const card = { bannoCardId, institutionId, correlationId };
button.hidden = true;

queryWalletProvisioning(card).then(status => {
  button.hidden = status !== WALLET_PROVISIONING_STATUS.ELIGIBLE;
});

button.addEventListener('click', () => {
  button.disabled = true; // prevent double taps; the app guards too
  requestWalletProvisioning(card);
});
```

`queryWalletProvisioning(card, timeout = 5000)` sends `query-wallet-provisioning` and resolves to a status. Older apps ignore unknown messages, so a missing reply resolves to `unavailable`.

Only the mobile apps can answer:
- In an iframe (Banno Online) or a plain browser, it resolves `unavailable` straight away without sending anything. Keep using web push provisioning there.
- In an Android webview, it first waits for the app to pass its message port, so it's safe to call on page load. The timeout covers that wait and the reply.

| Status | When |
| --- | --- |
| `eligible` | The ability is on, the card is eligible, the device can add passes, and the card isn't already on the phone or paired watch. |
| `alreadyAdded` | The card is already in Wallet on every device it could go on. |
| `unavailable` | Anything else: ability off, card ineligible, lookup failed, institution mismatch, message not from the expected page, or an older app. |

`requestWalletProvisioning(card)` sends `request-wallet-provisioning` and returns whether it was sent. The app closes the web view and shows its own screens, so there is no reply. It isn't sent from an iframe or a plain browser.

Notes:
- `bannoCardId` is the card ID (`CardId`); for credit cards it is the account ID. Never send a PAN.
- The app only accepts these messages from the main frame whose origin matches the SSO page's host. Messages from an iframe or another origin are ignored.

### Host reply

The app answers a query by dispatching a window event with the same `correlationId`:

```js
window.dispatchEvent(new CustomEvent('banno-wallet-provisioning', {
  detail: { correlationId: '…', status: 'eligible' },
}));
```

On iOS, build `detail` with `JSONEncoder`. Never interpolate strings into the script: `correlationId` comes from the page, so interpolating it would let the page inject script.
