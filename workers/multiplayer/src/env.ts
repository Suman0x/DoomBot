export interface Env extends Cloudflare.Env {
  MONGODB_URI?: string;
  JWT_SECRET?: string;
  CLIENT_URL?: string;
}
