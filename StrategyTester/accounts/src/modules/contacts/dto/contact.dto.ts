import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { MAX_CSV_LENGTH, MAX_LABEL_LENGTH } from '../contacts.constants';

const MAX_HANDLE_TEXT = 200; // a profile address with its parameters

export class CreateContactDto {
  @ApiProperty({ example: '@solana', description: 'X handle, with or without the @, or the address of the profile' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_HANDLE_TEXT)
  handle: string;

  @ApiPropertyOptional({ example: 'Solana', description: 'Free text to recognise the contact' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_LABEL_LENGTH)
  label?: string;
}

export class ImportContactsDto {
  @ApiProperty({ example: 'handle,nom\n@solana,Solana', description: 'Text of the CSV file. Delimiter , ; tab or |, header line optional' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_CSV_LENGTH)
  csv: string;
}

export class ContactParamsDto {
  @ApiProperty({ example: 'solana', description: 'X handle of the contact' })
  @IsString()
  @MaxLength(MAX_HANDLE_TEXT)
  handle: string;
}
