import { createContactMessage } from '../repositories/contactRepository.js';
import { jsonResponse, parseJsonBody, withHandler } from '../utils/http.js';
import { requireNonEmptyString, validateEmail } from '../utils/validation.js';

export const createContactHandler = withHandler(async (event) => {
  const body = parseJsonBody(event);
  const name = requireNonEmptyString(body.name, 'name', 120);
  const email = validateEmail(body.email, 'email');
  const message = requireNonEmptyString(body.message, 'message', 2000);

  const contact = await createContactMessage({ name, email, message });

  return jsonResponse(201, {
    success: true,
    contact,
  });
});
