// Shared by every integration: the JSON body of a response, or an IntegrationRequestError.
import { IntegrationRequestError } from './errors/integration.errors';

export async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new IntegrationRequestError('response body is not JSON');
  }
}
