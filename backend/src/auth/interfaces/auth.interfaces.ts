export interface JwtPayload {
  sub: string;
  email: string;
  tv: number;
  iat?: number;
  exp?: number;
}

export interface AuthenticatedUser {
  id: string;
  fullName: string;
  email: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface AuthResponse {
  user: AuthenticatedUser;
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
}
