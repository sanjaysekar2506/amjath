const ACCOUNT_KEY = "bamboo-bricks-admin-account";
const SESSION_KEY = "bamboo-bricks-admin-session";

interface AdminAccount {
  username: string;
  salt: string;
  passwordHash: string;
}

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const hashPassword = async (password: string, salt: string) => {
  const encoded = new TextEncoder().encode(`${salt}:${password}`);
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoded)));
};

export const hasAdminAccount = () => localStorage.getItem(ACCOUNT_KEY) !== null;

export const createAdminAccount = async (username: string, password: string) => {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const account: AdminAccount = {
    username: username.trim(),
    salt,
    passwordHash: await hashPassword(password, salt),
  };
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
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

export const isAdminSignedIn = () => sessionStorage.getItem(SESSION_KEY) === "true";

export const signOutAdmin = () => sessionStorage.removeItem(SESSION_KEY);
