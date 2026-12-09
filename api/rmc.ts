import {
  handleRmcApiRequest,
  type ApiRequestLike,
  type ApiResponseLike,
} from '../server/rmcApi.ts';

export default async function handler(
  req: ApiRequestLike,
  res: ApiResponseLike
): Promise<void> {
  await handleRmcApiRequest(req, res);
}
