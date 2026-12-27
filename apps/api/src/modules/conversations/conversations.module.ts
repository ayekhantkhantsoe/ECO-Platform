import { Module } from '@nestjs/common';

import { ConversationEmails } from './conversation-emails.js';
import {
  AdminConversationsController,
  ConversationsController,
  SellerConversationsController,
} from './conversations.controller.js';
import { ConversationsService } from './conversations.service.js';

/**
 * Negotiate a deal and bundle offers (F01, F07; spec §3 and S4): one thread per request with a
 * single shop, and immutable quote versions. Sourcing and budget requests are not built.
 */
@Module({
  controllers: [
    ConversationsController,
    SellerConversationsController,
    AdminConversationsController,
  ],
  providers: [ConversationsService, ConversationEmails],
})
export class ConversationsModule {}
