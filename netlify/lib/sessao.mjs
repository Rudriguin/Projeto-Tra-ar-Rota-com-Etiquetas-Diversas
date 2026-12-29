import { getUser, verifyRequestOrigin } from '@netlify/identity';
import { getDatabase } from '@netlify/database';
import { dados } from './dados.mjs';

export const real = () => ({
  user: getUser,
  checkOrigin: verifyRequestOrigin,
  db: dados(getDatabase().sql),
});

export const isAdmin = user => (user.roles || []).includes('admin');
