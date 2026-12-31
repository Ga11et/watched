import { Injectable } from '@nestjs/common';
import jwt, {
  type Algorithm,
  JsonWebTokenError,
  type SignOptions,
  TokenExpiredError,
} from 'jsonwebtoken';
import { isUuid } from '../common/utils/uuid.util';
import type { UserAccount } from '../users/users.types';
import type { JwtPayload, VerifyTokenResult } from './auth.types';

const signingAlgorithms = [
  'HS256',
  'HS384',
  'HS512',
  'RS256',
  'RS384',
  'RS512',
  'ES256',
  'ES384',
  'ES512',
  'PS256',
  'PS384',
  'PS512',
] as const satisfies readonly Algorithm[];

function isLifetime(
  value: string,
): value is Extract<SignOptions['expiresIn'], string> {
  return (
    /^(?:\d+|\d*\.\d+) *(?:years?|yrs?|y|weeks?|w|days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s|milliseconds?|msecs?|ms)?$/i.test(
      value,
    ) && parseFloat(value) > 0
  );
}

@Injectable()
export class JwtService {
  private getSecret(): string {
    const secret = process.env.JWT_SECRET;

    if (!secret?.trim()) {
      throw new Error('JWT_SECRET not configured');
    }

    return secret;
  }

  private getAlgorithm(): Algorithm {
    const configured = process.env.JWT_ALGORITHM ?? 'HS256';
    const algorithm = signingAlgorithms.find((name) => name === configured);
    if (!algorithm) throw new Error('Invalid JWT_ALGORITHM');
    return algorithm;
  }

  private getDefaultExpiresIn(): NonNullable<SignOptions['expiresIn']> {
    const lifetime = process.env.JWT_EXPIRES_IN ?? '24h';
    if (!isLifetime(lifetime)) throw new Error('Invalid JWT_EXPIRES_IN');
    return lifetime;
  }

  generateToken(
    user: Pick<UserAccount, 'id' | 'username' | 'name' | 'role'>,
  ): string {
    const payload: JwtPayload = {
      userId: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
    };

    return jwt.sign(payload, this.getSecret(), {
      algorithm: this.getAlgorithm(),
      expiresIn: this.getDefaultExpiresIn(),
    });
  }

  verifyToken(token: string): VerifyTokenResult {
    const secret = this.getSecret();
    const algorithm = this.getAlgorithm();
    let decoded: unknown;
    try {
      decoded = jwt.verify(token, secret, { algorithms: [algorithm] });
    } catch (error: unknown) {
      if (error instanceof TokenExpiredError) return { kind: 'expired' };
      if (error instanceof JsonWebTokenError || error instanceof SyntaxError) {
        return { kind: 'invalid' };
      }
      throw error;
    }
    if (
      typeof decoded !== 'object' ||
      decoded === null ||
      !('exp' in decoded) ||
      typeof decoded.exp !== 'number' ||
      !Number.isFinite(decoded.exp) ||
      !('userId' in decoded) ||
      typeof decoded.userId !== 'string' ||
      !isUuid(decoded.userId)
    ) {
      return { kind: 'invalid' };
    }

    return { kind: 'valid', userId: decoded.userId };
  }
}
