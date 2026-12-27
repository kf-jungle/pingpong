import { createApi, type Transport } from "../../shared/api/client";
import { apiOrigin } from "../../shared/api/session";
import { roomDetailSchema, type RoomDetail } from "./roomSchemas";

export type FetchRoomDetail = (
  roomId: string,
  roomToken: string,
  signal?: AbortSignal,
) => Promise<RoomDetail>;

export function createRoomApi(
  transport: Transport = (path, init) => fetch(apiOrigin() + path, init),
) {
  const request = createApi(transport);

  return {
    /** 입장 직후와 WebSocket 재연결 뒤 최신 방 상태(GET /rooms/{room_id})를 조회한다. */
    fetchRoomDetail(
      roomId: string,
      roomToken: string,
      signal?: AbortSignal,
    ): Promise<RoomDetail> {
      return request("R024", roomDetailSchema, {
        params: { room_id: roomId },
        headers: { Authorization: `Bearer ${roomToken}` },
        signal,
      });
    },
  };
}

export const defaultRoomApi = createRoomApi();
