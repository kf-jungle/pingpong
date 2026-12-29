---
owner: 영민
coverage: 설계 중심
---
# 일반 파일 업로드와 접근 권한

[연결된 책임과 안건](../../generated/dependencies.md#messaging-files)

채팅 첨부와 프로필 사진의 공통 업로드 경로를 맡는다. 복제용 음성 샘플은 별도로 관리한다.

## 처리 흐름

일반 파일의 업로드 권한과 조회 권한을 구분한다. 업로드가 끝난 파일을 메시지나 프로필에 연결하고 접근이 제한된 사용자는 다운로드를 거절하는 설계다.

## 어디까지 바꿀 수 있나

영민은 파일 수명·권한·용량 검사를 관리한다. 소희의 채팅과 지호의 프로필은 파일 식별자를 사용한다. 음성 샘플 접근 권한을 일반 파일로 재사용하지 않는다.

## 함께 확인할 장면

첨부가 완료되기 전에 전송을 시도하거나 채널을 나간 뒤 다운로드할 때 허용되지 않은 파일이 노출되지 않아야 한다.

## 구현과 근거

[FileController.java](../../../backend/src/main/java/com/pingpong/api/file/FileController.java) · [ProfileController.java](../../../backend/src/main/java/com/pingpong/api/profile/ProfileController.java) · [room-friend-dm-file.md](../../api/p0/room-friend-dm-file.md)
