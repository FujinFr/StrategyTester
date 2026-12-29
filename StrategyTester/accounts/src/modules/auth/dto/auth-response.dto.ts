import { ApiProperty } from '@nestjs/swagger';

export class SessionUserDto {
  @ApiProperty({ example: '65a1f0c2e4b0a1b2c3d4e5f6', description: 'Id of the user' })
  id: string;

  @ApiProperty({ example: 'ada@example.com', description: 'E-mail address, lower case' })
  email: string;

  @ApiProperty({ example: 'Ada', description: 'Displayed name' })
  name: string;
}

export class SignInMethodsDto {
  @ApiProperty({ description: 'Google keys are set: "Sign in with Google" works' })
  google: boolean;

  @ApiProperty({ description: 'Apple keys are set: "Sign in with Apple" works' })
  apple: boolean;

  @ApiProperty({ description: 'A mail server is set: addresses are verified and a forgotten password can be reset' })
  email: boolean;
}
