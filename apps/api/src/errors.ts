function httpError(statusCode: number, message: string) {
  return Object.assign(new Error(message), { statusCode });
}

export const unauthorized = (message = "Πρέπει να συνδεθείς") => httpError(401, message);
export const forbidden = (message = "Δεν έχεις δικαίωμα για αυτή την ενέργεια") => httpError(403, message);
export const notFound = (message: string) => httpError(404, message);
export const conflict = (message: string) => httpError(409, message);
export const tooManyRequests = (message = "Πάρα πολλές προσπάθειες. Δοκίμασε ξανά αργότερα") => httpError(429, message);
