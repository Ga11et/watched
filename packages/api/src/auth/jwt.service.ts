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

interface GenerateTokenOptions {
  expiresIn?: SignOptions['expiresIn'];
}

@Injectable()
export class JwtService {
  private getSecret(): string {
    const secret = process.env.JWT_SECRET;

    if (!secret) {
      throw new Error('JWT_SECRET not configured');
    }

    return secret;
  }

  private getAlgorithm(): Algorithm {
    return (process.env.JWT_ALGORITHM as Algorithm) || 'HS256';
  }

  private getDefaultExpiresIn(): NonNullable<SignOptions['expiresIn']> {
    return (process.env.JWT_EXPIRES_IN as SignOptions['expiresIn']) || '24h';
  }

  generateToken(
    user: Pick<UserAccount, 'id' | 'username' | 'name' | 'role'>,
    options?: GenerateTokenOptions,
  ): string {
    const payload: JwtPayload = {
      userId: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
    };

    return jwt.sign(payload, this.getSecret(), {
      algorithm: this.getAlgorithm(),
      expiresIn: options?.expiresIn || this.getDefaultExpiresIn(),
    });
  }

  verifyToken(token: string): VerifyTokenResult {
    try {
      const decoded = jwt.verify(token, this.getSecret(), {
        algorithms: [this.getAlgorithm()],
      });
      if (
        typeof decoded === 'string' ||
        typeof decoded.userId !== 'string' ||
        !isUuid(decoded.userId)
      ) {
        return { kind: 'invalid' };
      }

      return { kind: 'valid', userId: decoded.userId };
    } catch (error: unknown) {
      if (error instanceof TokenExpiredError) return { kind: 'expired' };
      if (error instanceof JsonWebTokenError) return { kind: 'invalid' };
      throw error;
    }
  }
}
