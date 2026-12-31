import Message from './message.js';

export const WALLET_PROVISIONING_MESSAGES = {
  QUERY: 'query-wallet-provisioning',
  REQUEST: 'request-wallet-provisioning',
};

/**
 * Base message for Apple/Google Wallet push provisioning.
 * bannoCardId is the swagger CardId (the account ID for credit cards). Never send a PAN.
 */
export class WalletProvisioning extends Message {
  /**
   * @param {string} type
   * @param {{bannoCardId: string, institutionId: string, correlationId: string}} card
   */
  constructor(type, card) {
    super(type);
    this.data = {
      bannoCardId: card.bannoCardId,
      institutionId: card.institutionId,
      correlationId: card.correlationId,
    };
  }
}

/** Asks the host whether a card can be added to Apple/Google Wallet. */
export class QueryWalletProvisioning extends WalletProvisioning {
  /** @param {{bannoCardId: string, institutionId: string, correlationId: string}} card */
  constructor(card) {
    super(WALLET_PROVISIONING_MESSAGES.QUERY, card);
  }
}

/** Asks the host to start native wallet provisioning. The host does not reply. */
export class RequestWalletProvisioning extends WalletProvisioning {
  /** @param {{bannoCardId: string, institutionId: string, correlationId: string}} card */
  constructor(card) {
    super(WALLET_PROVISIONING_MESSAGES.REQUEST, card);
  }
}
