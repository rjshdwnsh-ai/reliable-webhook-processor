
import {
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

class WebhookDataDto {
  @IsOptional()
  @IsString()
  simulate?: string;

  [key: string]: unknown;
}

export class CreateWebhookDto {
  @IsString()
  @IsNotEmpty()
  eventId: string;

  @IsString()
  @IsNotEmpty()
  orderId: string;

  @IsOptional()
  @IsObject()
  data?: Record<string, unknown>;
}
