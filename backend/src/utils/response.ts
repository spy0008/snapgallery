
import type { Context } from 'hono'

export function successResponse<T>(
  c: Context,
  data: T,
  message = 'Request successful',
  status: 200 | 201 = 200
) {
  return c.json(
    {
      success: true,
      message,
      data,
    },
    status
  )
}

export function errorResponse(
  c: Context,
  code: string,
  message: string,
  statusCode?: 400 | 401 | 403 | 404 | 409 | 410 | 413 | 422 | 429 | 500 | 503
) {
  return c.json(
    {
      success: false,
      error: {
        code,
        message,
      },
    },
    statusCode
  )
}
