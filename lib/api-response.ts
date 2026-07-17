export type ApiError = {
  error: {
    code: string;
    message: string;
    details?: any;
  };
};

export function apiError(code: string, message: string, details?: any): ApiError {
  return { error: { code, message, details } };
}

export function apiSuccess<T>(data: T) {
  return { data };
}
