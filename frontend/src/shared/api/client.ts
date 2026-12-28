import { z } from "zod";
import { endpoints, type EndpointId } from "./catalog";

type Options = {
  params?: Record<string, string>;
  query?: Record<string, string>;
  headers?: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
};
export class ApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, status: number) {
    super(code);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}
export type Transport = (path: string, init: RequestInit) => Promise<Response>;
export function apiPath(id: EndpointId, { params = {}, query }: Options = {}) {
  const path = endpoints[id].path.replace(/\{([^}]+)\}/g, (_, key: string) => {
    const value = params[key];
    if (!value) throw new ApiError("MISSING_PARAMETER", 0);
    return encodeURIComponent(value);
  });
  const search = new URLSearchParams(query).toString();
  return "/api/v1" + path + (search ? "?" + search : "");
}
// 응답 스키마에서 필드 검증과 camelCase 변환을 함께 수행한다.
export function createApi(transport: Transport) {
  return async function request<T>(
    id: EndpointId,
    schema: z.ZodType<T>,
    options: Options = {},
  ): Promise<T> {
    const path = apiPath(id, options);
    const { body, headers, signal } = options;
    const mergedHeaders =
      body !== undefined
        ? { "Content-Type": "application/json", ...headers }
        : headers;
    const response = await transport(path, {
      method: endpoints[id].method,
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(10000)])
        : AbortSignal.timeout(10000),
      ...(mergedHeaders ? { headers: mergedHeaders } : {}),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const data: unknown =
      response.status === 204
        ? undefined
        : await response.json().catch((error: unknown) => {
            // 성공 헤더 뒤 본문 수신이 끊기면 네트워크 오류를 전달한다. 거절 응답은 HTTP 상태를 보존한다.
            if (
              response.ok &&
              (error instanceof TypeError || error instanceof DOMException)
            )
              throw error;
            throw new ApiError("INVALID_RESPONSE", response.status);
          });
    if (!response.ok) {
      const parsed = z.object({ code: z.string() }).safeParse(data);
      throw new ApiError(
        parsed.success ? parsed.data.code : "REQUEST_FAILED",
        response.status,
      );
    }
    const parsed = schema.safeParse(data);
    if (!parsed.success)
      throw new ApiError("INVALID_RESPONSE", response.status);
    return parsed.data;
  };
}
