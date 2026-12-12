// [CodeFlow · backend Studio]
// API sinh code của Studio: validate, xem trước file (tab Xem code), Generate trả về file zip.

import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import type { AuthUser } from '../../common/types';
import { idParam } from '../../common/validation/fields';
import { GenerateDto } from './dto/generate.dto';
import { GenerateService } from './generate.service';

@Controller('projects')
export class GenerateController {
  constructor(private readonly generate: GenerateService) {}

  @HttpCode(200)
  @Post(':id/validate')
  validate(@CurrentUser() user: AuthUser, @Param('id', idParam) id: string) {
    return this.generate.validate(user, id);
  }

  /** Danh sách `{ path, content }` các file sẽ có trong zip, dùng cho tab "Xem code" */
  @RateLimit('generate')
  @Get(':id/code')
  code(@CurrentUser() user: AuthUser, @Param('id', idParam) id: string) {
    return this.generate.preview(user, id);
  }

  @RateLimit('generate')
  @HttpCode(200)
  @Post(':id/generate')
  async generateZip(
    @CurrentUser() user: AuthUser,
    @Param('id', idParam) id: string,
    @Body() dto: GenerateDto,
    @Res() res: Response,
  ) {
    const zip = await this.generate.generate(user, id, dto);
    res
      .status(200)
      .set({
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${zip.name}.zip"`,
        'Content-Length': String(zip.data.byteLength),
        'Cache-Control': 'no-store',
      })
      .end(Buffer.from(zip.data));
  }
}
