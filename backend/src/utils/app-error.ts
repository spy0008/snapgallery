export type AppErrorStatus =
  | 400
  | 401
  | 403
  | 404
  | 409
  | 410
  | 413
  | 422
  | 429
  | 500
  | 503;

export class AppError extends Error {
  constructor(
    public statusCode: AppErrorStatus,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}
