import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Get,
  Param,
} from '@nestjs/common';
import { WebhooksService } from './webhooks.service.js';
import { CreateWebhookDto } from './create-webhook.dto.js';

@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  create(@Body() dto: CreateWebhookDto) {
    return this.webhooksService.create(dto);
  }

  @Post(':eventId/retry')
  @HttpCode(HttpStatus.OK)
  async retry(@Param('eventId') eventId: string) {
    return this.webhooksService.retry(eventId);
  }

  @Get()
  async findAll() {
    return this.webhooksService.findAll();
  }
}