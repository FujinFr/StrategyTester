// /x-contacts: the X accounts of the signed-in user. One line per route, delegated to ContactsService.
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse,
  ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { SessionGuard } from '../../auth/guards/session.guard';
import type { ISessionUser } from '../../auth/interfaces/auth.interface';
import { ContactParamsDto, CreateContactDto, ImportContactsDto } from '../dto/contact.dto';
import { ContactDto, ContactImportDto, ContactListDto } from '../dto/contact-response.dto';
import { ContactsService } from '../services/contacts.service';

@ApiTags('X contacts')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'No valid session' })
@UseGuards(SessionGuard)
@Controller('x-contacts')
export class ContactsController {
  constructor(private readonly contactsService: ContactsService) {}

  @ApiOperation({ summary: 'The contacts of the signed-in user, by handle' })
  @ApiOkResponse({ type: ContactListDto })
  @Get()
  list(@CurrentUser() user: ISessionUser): Promise<ContactListDto> {
    return this.contactsService.list(user.id);
  }

  @ApiOperation({ summary: 'Add one contact' })
  @ApiCreatedResponse({ type: ContactDto })
  @ApiBadRequestResponse({ description: 'Not an X handle' })
  @ApiConflictResponse({ description: 'Already in the list, or the list is full' })
  @Post()
  add(@CurrentUser() user: ISessionUser, @Body() body: CreateContactDto): Promise<ContactDto> {
    return this.contactsService.add(user.id, body.handle, body.label);
  }

  @ApiOperation({ summary: 'Add the contacts of a CSV file; those already in the list are left untouched, bad lines are reported' })
  @ApiOkResponse({ type: ContactImportDto })
  @ApiBadRequestResponse({ description: 'Empty file, or a quote that is never closed' })
  @ApiConflictResponse({ description: 'The file would take the list past its limit: nothing is added' })
  @HttpCode(HttpStatus.OK)
  @Post('import')
  importCsv(@CurrentUser() user: ISessionUser, @Body() body: ImportContactsDto): Promise<ContactImportDto> {
    return this.contactsService.importCsv(user.id, body.csv);
  }

  @ApiOperation({ summary: 'Remove one contact' })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiBadRequestResponse({ description: 'Not an X handle' })
  @ApiNotFoundResponse({ description: 'Not in the list' })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete(':handle')
  remove(@CurrentUser() user: ISessionUser, @Param() params: ContactParamsDto): Promise<void> {
    return this.contactsService.remove(user.id, params.handle);
  }

  @ApiOperation({ summary: 'Empty the list' })
  @ApiNoContentResponse({ description: 'The list is empty' })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete()
  removeAll(@CurrentUser() user: ISessionUser): Promise<void> {
    return this.contactsService.removeAll(user.id);
  }
}
