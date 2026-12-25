import {handleRmcAiRequest} from '../server/aiApi.ts';
import type {ApiRequestLike, ApiResponseLike} from '../server/rmcApi.ts';

export default async function handler(
  req: ApiRequestLike,
  res: ApiResponseLike
): Promise<void> {
  await handleRmcAiRequest(req, res);
}
