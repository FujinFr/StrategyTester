import { ApiProperty } from '@nestjs/swagger';

export class ContactDto {
  @ApiProperty({ example: 'solana', description: 'X handle, lower case, without the @' })
  handle: string;

  @ApiProperty({ type: String, nullable: true, example: 'Solana', description: 'Free text of the user, null when there is none' })
  label: string | null;

  @ApiProperty({ type: String, format: 'date-time', example: '2026-12-29T10:00:00.000Z', description: 'Instant the contact was added (UTC)' })
  createdAt: Date;
}

export class ContactListDto {
  @ApiProperty({ type: [ContactDto], description: 'The whole list, by handle' })
  items: ContactDto[];
}

export class ContactRejectionDto {
  @ApiProperty({ example: 4, description: 'Line of the file, the first one being 1' })
  line: number;

  @ApiProperty({ example: 'not a handle', description: 'What was read there, cut to 80 characters' })
  value: string;
}

export class ContactImportDto {
  @ApiProperty({ example: 120, description: 'Contacts added' })
  added: number;

  @ApiProperty({ example: 3, description: 'Contacts of the file already in the list, left untouched' })
  alreadyPresent: number;

  @ApiProperty({ example: 1, description: 'Lines without a valid X handle' })
  rejectedCount: number;

  @ApiProperty({ type: [ContactRejectionDto], description: 'The first 20 of these lines' })
  rejected: ContactRejectionDto[];
}
