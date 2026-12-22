import { BlockList, isIP } from 'node:net';
import { addressTrackerOf } from './request-tracker';

const PRIVATE_IPV4 = [
  ['127.0.0.0', 8],
  ['10.0.0.0', 8],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['169.254.0.0', 16],
  ['100.64.0.0', 10],
] as const;

const PRIVATE_IPV6 = [
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
] as const;

const privateAddresses = new BlockList();
for (const [network, prefix] of PRIVATE_IPV4) {
  privateAddresses.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of PRIVATE_IPV6) {
  privateAddresses.addSubnet(network, prefix, 'ipv6');
}

export function visitorAddressOf(req: { ip?: unknown }): string | null {
  if (typeof req.ip !== 'string') return null;
  const version = isIP(req.ip);
  if (version === 0) return null;
  const isPrivate = privateAddresses.check(
    req.ip,
    version === 4 ? 'ipv4' : 'ipv6',
  );
  return isPrivate ? null : addressTrackerOf(req);
}
