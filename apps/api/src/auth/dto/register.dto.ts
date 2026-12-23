import { IsOptional, IsString, MaxLength } from 'class-validator';
import { RegisterRequest } from '@asobeast/shared';
import { IsMailAddress } from './mail-address.decorator';
import { IsPassword } from './password.decorator';

export class RegisterDto implements RegisterRequest {
  @IsMailAddress()
  email!: string;

  @IsPassword()
  password!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;
}
