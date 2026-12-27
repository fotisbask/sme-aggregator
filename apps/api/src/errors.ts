function httpError(statusCode: number, message: string) {
  return Object.assign(new Error(message), { statusCode });
}

export const notFound = (message: string) => httpError(404, message);
export const conflict = (message: string) => httpError(409, message);
