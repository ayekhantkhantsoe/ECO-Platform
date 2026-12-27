import {
  acceptQuoteSchema,
  createRequestSchema,
  requestMessageSchema,
  sendQuoteSchema,
  type CreateRequestInput,
  type RequestMessageInput,
  type SendQuoteInput,
} from '@eco/shared';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';

import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser, Roles } from '../../common/auth/decorators.js';
import { ConversationsService } from './conversations.service.js';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The customer's requests. Errors: 404 not theirs; see the service for 409 codes. */
@Controller('conversations')
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.conversations.list(user.id);
  }

  @Get('draft')
  draft(
    @CurrentUser() user: AuthUser,
    @Query('variant') variantId?: string,
    @Query('qty') qty?: string,
    @Query('shop') shopSlug?: string,
  ) {
    if (variantId && !UUID.test(variantId)) throw new BadRequestException();
    const quantity = Math.min(
      Math.max(Number.parseInt(qty ?? '1', 10) || 1, 1),
      10,
    );
    return this.conversations.draft(user.id, {
      variantId,
      quantity,
      shopSlug,
    });
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.conversations.get(user.id, id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createRequestSchema }) body: CreateRequestInput,
  ) {
    return this.conversations.create(user.id, body);
  }

  @Post(':id/messages')
  reply(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: requestMessageSchema }) body: RequestMessageInput,
  ) {
    return this.conversations.reply(user.id, id, body);
  }

  @Post(':id/close')
  @HttpCode(200)
  close(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.conversations.close(user.id, id);
  }

  /** Accepting is not paying: it makes the order the customer then pays. */
  @Post(':id/quotes/:version/accept')
  @HttpCode(200)
  accept(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('version', ParseIntPipe) version: number,
    @Body({ schema: acceptQuoteSchema }) body: { addressId: string },
  ) {
    return this.conversations.accept(user.id, id, version, body.addressId);
  }
}

/** The shop's inbox. */
@Controller('seller/conversations')
export class SellerConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.conversations.listForShop(user.id);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.conversations.getForShop(user.id, id);
  }

  @Post(':id/messages')
  reply(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: requestMessageSchema }) body: RequestMessageInput,
  ) {
    return this.conversations.replyForShop(user.id, id, body);
  }

  @Post(':id/quotes')
  quote(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: sendQuoteSchema }) body: SendQuoteInput,
  ) {
    return this.conversations.quote(user.id, id, body);
  }
}

/** Staff can look, not answer: the shop owns the conversation. */
@Controller('admin/conversations')
@Roles('STAFF', 'ADMIN')
export class AdminConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  @Get()
  list() {
    return this.conversations.listAll();
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.conversations.getAny(id);
  }
}
