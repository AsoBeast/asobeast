import type { InviteMemberRequest } from '@asobeast/shared';
import { IsMailAddress } from './mail-address.decorator';

export class InviteMemberDto implements InviteMemberRequest {
  @IsMailAddress()
  email!: string;
}
