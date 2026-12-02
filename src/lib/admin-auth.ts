const ACCOUNT_KEY = "bamboo-bricks-admin-account";
const SESSION_KEY = "bamboo-bricks-admin-session";

interface AdminAccount {
  username: string;
  salt: string;
  passwordHash: string;
  recoverySalt?: string;
  recoveryHash?: string;
}

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const hashPassword = async (password: string, salt: string) => {
  const encoded = new TextEncoder().encode(`${salt}:${password}`);
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoded)));
};

const normalizeRecoveryCode = (code: string) => code.replace(/[^a-z0-9]/gi, "").toUpperCase();

const makeRecoveryCode = () => {
  const code = toHex(crypto.getRandomValues(new Uint8Array(12))).toUpperCase();
  return code.match(/.{1,4}/g)?.join("-") ?? code;
};

const saveRecoveryCode = async (account: AdminAccount) => {
  const recoveryCode = makeRecoveryCode();
  const recoverySalt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  account.recoverySalt = recoverySalt;
  account.recoveryHash = await hashPassword(normalizeRecoveryCode(recoveryCode), recoverySalt);
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
  return recoveryCode;
};

export const hasAdminAccount = () => localStorage.getItem(ACCOUNT_KEY) !== null;

export const createAdminAccount = async (username: string, password: string) => {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const account: AdminAccount = {
    username: username.trim(),
    salt,
    passwordHash: await hashPassword(password, salt),
  };
  const recoveryCode = await saveRecoveryCode(account);
  return recoveryCode;
};

export const signInAdmin = async (username: string, password: string) => {
  const savedAccount = localStorage.getItem(ACCOUNT_KEY);
  if (!savedAccount) return false;

  const account = JSON.parse(savedAccount) as AdminAccount;
  const passwordHash = await hashPassword(password, account.salt);
  const valid = account.username === username.trim() && account.passwordHash === passwordHash;
  if (valid) sessionStorage.setItem(SESSION_KEY, "true");
  return valid;
};

export const ensureAdminRecoveryCode = async () => {
  const savedAccount = localStorage.getItem(ACCOUNT_KEY);
  if (!savedAccount) throw new Error("Admin account was not found.");

  const account = JSON.parse(savedAccount) as AdminAccount;
  if (account.recoverySalt && account.recoveryHash) return null;
  return saveRecoveryCode(account);
};

export const resetAdminPassword = async (
  username: string,
  recoveryCode: string,
  newPassword: string
) => {
  const savedAccount = localStorage.getItem(ACCOUNT_KEY);
  if (!savedAccount) return null;

  const account = JSON.parse(savedAccount) as AdminAccount;
  if (!account.recoverySalt || !account.recoveryHash || account.username !== username.trim()) {
    return null;
  }

  const recoveryHash = await hashPassword(normalizeRecoveryCode(recoveryCode), account.recoverySalt);
  if (recoveryHash !== account.recoveryHash) return null;

  const passwordSalt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  account.salt = passwordSalt;
  account.passwordHash = await hashPassword(newPassword, passwordSalt);
  const replacementRecoveryCode = await saveRecoveryCode(account);
  sessionStorage.setItem(SESSION_KEY, "true");
  return replacementRecoveryCode;
};

export const isAdminSignedIn = () => sessionStorage.getItem(SESSION_KEY) === "true";

export const signOutAdmin = () => sessionStorage.removeItem(SESSION_KEY);
