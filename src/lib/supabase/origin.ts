import "server-only";

export function appUrl(path: string) {
  const origin = process.env.APP_ORIGIN;
  if (!origin) throw new Error("Configure APP_ORIGIN para usar o login.");
  return new URL(path, origin);
}
