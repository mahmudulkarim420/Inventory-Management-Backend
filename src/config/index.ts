import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: Number(process.env.PORT) || 5000,
  node_env: process.env.NODE_ENV || 'development',
  database_url: process.env.DATABASE_URL as string,
  jwt_secret: process.env.JWT_SECRET || 'super_secret_key_change_in_production',
  jwt_expires_in: process.env.JWT_EXPIRES_IN || '1d',
  jwt_refresh_secret: process.env.JWT_REFRESH_SECRET || 'super_refresh_secret_key_change_in_production',
  jwt_refresh_expires_in: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  bcrypt_salt_rounds: Number(process.env.BCRYPT_SALT_ROUNDS) || 10,
};

export default config;
