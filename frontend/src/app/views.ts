import { lazy, type ComponentType } from "react";
import type { ScreenId } from "./screens";
import { PartyCallScreen } from "../features/call/PartyCallScreen";
export const views: Record<ScreenId, ComponentType> = {
  login: lazy(async () => ({
    default: (await import("../features/onboarding/views")).LoginScreen,
  })),
  code: lazy(async () => ({
    default: (await import("../features/onboarding/views")).CodeScreen,
  })),
  "code-ok": lazy(async () => ({
    default: (await import("../features/onboarding/views")).CodeOkScreen,
  })),
  "code-error": lazy(async () => ({
    default: (await import("../features/onboarding/views")).CodeErrorScreen,
  })),
  "login-code": lazy(async () => ({
    default: (await import("../features/onboarding/views")).LoginCodeScreen,
  })),
  password: lazy(async () => ({
    default: (await import("../features/onboarding/views")).PasswordScreen,
  })),
  "profile-setup": lazy(async () => ({
    default: (await import("../features/onboarding/views")).ProfileSetupScreen,
  })),
  consent: lazy(async () => ({
    default: (await import("../features/onboarding/views")).ConsentScreen,
  })),
  "device-check": lazy(async () => ({
    default: (await import("../features/onboarding/views")).DeviceCheckScreen,
  })),
  "mic-denied": lazy(async () => ({
    default: (await import("../features/onboarding/views")).MicDeniedScreen,
  })),
  "voice-enroll": lazy(async () => ({
    default: (await import("../features/onboarding/views")).VoiceEnrollScreen,
  })),
  guest: lazy(async () => ({
    default: (await import("../features/onboarding/views")).GuestScreen,
  })),
  home: lazy(async () => ({
    default: (await import("../features/party/views")).HomeScreen,
  })),
  "party-confirm": lazy(async () => ({
    default: (await import("../features/party/views")).PartyConfirmScreen,
  })),
  "party-invite": lazy(async () => ({
    default: (await import("../features/party/views")).PartyInviteScreen,
  })),
  friends: lazy(async () => ({
    default: (await import("../features/friends/views")).FriendsScreen,
  })),
  "friend-requests": lazy(async () => ({
    default: (await import("../features/friends/views")).FriendRequestsScreen,
  })),
  dm: lazy(async () => ({
    default: (await import("../features/chat/views")).DmScreen,
  })),
  "dm-group": lazy(async () => ({
    default: (await import("../features/friends/views")).DmGroupScreen,
  })),
  "dm-call": lazy(async () => ({
    default: (await import("../features/friends/views")).DmCallScreen,
  })),
  "dm-warning": lazy(async () => ({
    default: (await import("../features/friends/views")).DmWarningScreen,
  })),
  explore: lazy(async () => ({
    default: (await import("../features/friends/views")).ExploreScreen,
  })),
  "party-call": PartyCallScreen,
  "call-queue": lazy(async () => ({
    default: (await import("../features/call/views")).CallQueueScreen,
  })),
  "call-member": lazy(async () => ({
    default: (await import("../features/call/views")).CallMemberScreen,
  })),
  "call-fallback": lazy(async () => ({
    default: (await import("../features/call/views")).CallFallbackScreen,
  })),
  "call-reconnect": lazy(async () => ({
    default: (await import("../features/call/views")).CallReconnectScreen,
  })),
  "call-fix": lazy(async () => ({
    default: (await import("../features/call/views")).CallFixScreen,
  })),
  "call-leave": lazy(async () => ({
    default: (await import("../features/call/views")).CallLeaveScreen,
  })),
  "round-report": lazy(async () => ({
    default: (await import("../features/call/views")).RoundReportScreen,
  })),
  "share-pick": lazy(async () => ({
    default: (await import("../features/call/views")).SharePickScreen,
  })),
  watch: lazy(async () => ({
    default: (await import("../features/call/views")).WatchScreen,
  })),
  overlay: lazy(async () => ({
    default: (await import("../features/call/views")).OverlayScreen,
  })),
  desktop: lazy(async () => ({
    default: (await import("../features/call/views")).DesktopScreen,
  })),
  "server-create": lazy(async () => ({
    default: (await import("../features/channel/views")).ServerCreateScreen,
  })),
  "channel-text": lazy(async () => ({
    default: (await import("../features/chat/views")).ChannelTextScreen,
  })),
  "channel-edit": lazy(async () => ({
    default: (await import("../features/chat/views")).ChannelEditScreen,
  })),
  thread: lazy(async () => ({
    default: (await import("../features/chat/views")).ThreadScreen,
  })),
  mention: lazy(async () => ({
    default: (await import("../features/chat/views")).MentionScreen,
  })),
  search: lazy(async () => ({
    default: (await import("../features/chat/views")).SearchScreen,
  })),
  upload: lazy(async () => ({
    default: (await import("../features/chat/views")).UploadScreen,
  })),
  schedule: lazy(async () => ({
    default: (await import("../features/chat/views")).ScheduleScreen,
  })),
  "channel-notice": lazy(async () => ({
    default: (await import("../features/channel/views")).ChannelNoticeScreen,
  })),
  "channel-forum": lazy(async () => ({
    default: (await import("../features/channel/views")).ChannelForumScreen,
  })),
  "channel-stage": lazy(async () => ({
    default: (await import("../features/channel/views")).ChannelStageScreen,
  })),
  "channel-voice": lazy(async () => ({
    default: (await import("../features/party/views")).ChannelVoiceScreen,
  })),
  "channel-create": lazy(async () => ({
    default: (await import("../features/channel/views")).ChannelCreateScreen,
  })),
  "channel-settings": lazy(async () => ({
    default: (await import("../features/channel/views")).ChannelSettingsScreen,
  })),
  "channel-delete": lazy(async () => ({
    default: (await import("../features/channel/views")).ChannelDeleteScreen,
  })),
  "server-options": lazy(async () => ({
    default: (await import("../features/channel/views")).ServerOptionsScreen,
  })),
  "server-invites": lazy(async () => ({
    default: (await import("../features/channel/views")).ServerInvitesScreen,
  })),
  glossary: lazy(async () => ({
    default: (await import("../features/channel/views")).GlossaryScreen,
  })),
  members: lazy(async () => ({
    default: (await import("../features/moderation/views")).MembersScreen,
  })),
  roles: lazy(async () => ({
    default: (await import("../features/moderation/views")).RolesScreen,
  })),
  automod: lazy(async () => ({
    default: (await import("../features/moderation/views")).AutomodScreen,
  })),
  "voice-warning": lazy(async () => ({
    default: (await import("../features/moderation/views")).VoiceWarningScreen,
  })),
  report: lazy(async () => ({
    default: (await import("../features/moderation/views")).ReportScreen,
  })),
  review: lazy(async () => ({
    default: (await import("../features/moderation/views")).ReviewScreen,
  })),
  "bulk-delete": lazy(async () => ({
    default: (await import("../features/moderation/views")).BulkDeleteScreen,
  })),
  sanction: lazy(async () => ({
    default: (await import("../features/moderation/views")).SanctionScreen,
  })),
  bans: lazy(async () => ({
    default: (await import("../features/moderation/views")).BansScreen,
  })),
  audit: lazy(async () => ({
    default: (await import("../features/moderation/views")).AuditScreen,
  })),
  "status-menu": lazy(async () => ({
    default: (await import("../features/settings/views")).StatusMenuScreen,
  })),
  "profile-card": lazy(async () => ({
    default: (await import("../features/settings/views")).ProfileCardScreen,
  })),
  "set-profile": lazy(async () => ({
    default: (await import("../features/settings/views")).SetProfileScreen,
  })),
  "set-server-profile": lazy(async () => ({
    default: (await import("../features/settings/views"))
      .SetServerProfileScreen,
  })),
  "set-voice": lazy(async () => ({
    default: (await import("../features/settings/views")).SetVoiceScreen,
  })),
  "set-translate": lazy(async () => ({
    default: (await import("../features/settings/views")).SetTranslateScreen,
  })),
  "set-filter": lazy(async () => ({
    default: (await import("../features/settings/views")).SetFilterScreen,
  })),
  "set-myvoice": lazy(async () => ({
    default: (await import("../features/settings/views")).SetMyvoiceScreen,
  })),
  "set-notify": lazy(async () => ({
    default: (await import("../features/settings/views")).SetNotifyScreen,
  })),
  "set-display": lazy(async () => ({
    default: (await import("../features/settings/views")).SetDisplayScreen,
  })),
  "set-agent": lazy(async () => ({
    default: (await import("../features/agent/views")).SetAgentScreen,
  })),
  "set-camera": lazy(async () => ({
    default: (await import("../features/settings/views")).SetCameraScreen,
  })),
  "set-keys": lazy(async () => ({
    default: (await import("../features/settings/views")).SetKeysScreen,
  })),
  "set-privacy": lazy(async () => ({
    default: (await import("../features/settings/views")).SetPrivacyScreen,
  })),
  "set-account": lazy(async () => ({
    default: (await import("../features/settings/views")).SetAccountScreen,
  })),
  "preview-text": lazy(async () => ({
    default: (await import("../features/workspace/views")).PreviewTextScreen,
  })),
  "party-board": lazy(async () => ({
    default: (await import("../features/party/views")).PartyBoardScreen,
  })),
  "room-chat": lazy(async () => ({
    default: (await import("../features/call/views")).RoomChatScreen,
  })),
  "preview-voice": lazy(async () => ({
    default: (await import("../features/agent/views")).PreviewVoiceScreen,
  })),
  slash: lazy(async () => ({
    default: (await import("../features/agent/views")).SlashScreen,
  })),
  clarify: lazy(async () => ({
    default: (await import("../features/agent/views")).ClarifyScreen,
  })),
  shared: lazy(async () => ({
    default: (await import("../features/agent/views")).SharedScreen,
  })),
  plugin: lazy(async () => ({
    default: (await import("../features/agent/views")).PluginScreen,
  })),
  "rec-start": lazy(async () => ({
    default: (await import("../features/records/views")).RecStartScreen,
  })),
  "rec-wait": lazy(async () => ({
    default: (await import("../features/records/views")).RecWaitScreen,
  })),
  "rec-live": lazy(async () => ({
    default: (await import("../features/records/views")).RecLiveScreen,
  })),
  "rec-sample": lazy(async () => ({
    default: (await import("../features/records/views")).RecSampleScreen,
  })),
  "rec-join": lazy(async () => ({
    default: (await import("../features/records/views")).RecJoinScreen,
  })),
  "rec-query": lazy(async () => ({
    default: (await import("../features/records/views")).RecQueryScreen,
  })),
  "rec-delete": lazy(async () => ({
    default: (await import("../features/records/views")).RecDeleteScreen,
  })),
  "rec-end": lazy(async () => ({
    default: (await import("../features/records/views")).RecEndScreen,
  })),
  "rec-stop": lazy(async () => ({
    default: (await import("../features/records/views")).RecStopScreen,
  })),
  "rec-alex": lazy(async () => ({
    default: (await import("../features/records/views")).RecAlexScreen,
  })),
  "rec-me": lazy(async () => ({
    default: (await import("../features/records/views")).RecMeScreen,
  })),
  "rec-refuse": lazy(async () => ({
    default: (await import("../features/records/views")).RecRefuseScreen,
  })),
  "no-cc": lazy(async () => ({
    default: (await import("../features/call/views")).NoCcScreen,
  })),
  "no-cc-chat": lazy(async () => ({
    default: (await import("../features/call/views")).NoCcChatScreen,
  })),
  reported: lazy(async () => ({
    default: (await import("../features/glossary/views")).ReportedScreen,
  })),
  meaning: lazy(async () => ({
    default: (await import("../features/glossary/views")).MeaningScreen,
  })),
  correction: lazy(async () => ({
    default: (await import("../features/glossary/views")).CorrectionScreen,
  })),
  corrected: lazy(async () => ({
    default: (await import("../features/glossary/views")).CorrectedScreen,
  })),
  "my-meaning": lazy(async () => ({
    default: (await import("../features/glossary/views")).MyMeaningScreen,
  })),
  "my-corrected": lazy(async () => ({
    default: (await import("../features/glossary/views")).MyCorrectedScreen,
  })),
  "terms-panel": lazy(async () => ({
    default: (await import("../features/glossary/views")).TermsPanelScreen,
  })),
  "term-recommend": lazy(async () => ({
    default: (await import("../features/glossary/views")).TermRecommendScreen,
  })),
  "term-add": lazy(async () => ({
    default: (await import("../features/glossary/views")).TermAddScreen,
  })),
  "server-menu": lazy(async () => ({
    default: (await import("../features/server/views")).ServerMenuScreen,
  })),
  "options-admin": lazy(async () => ({
    default: (await import("../features/server/views")).OptionsAdminScreen,
  })),
  "game-edit": lazy(async () => ({
    default: (await import("../features/server/views")).GameEditScreen,
  })),
  drafts: lazy(async () => ({
    default: (await import("../features/server/views")).DraftsScreen,
  })),
  "invite-active": lazy(async () => ({
    default: (await import("../features/server/views")).InviteActiveScreen,
  })),
  "invite-reset": lazy(async () => ({
    default: (await import("../features/server/views")).InviteResetScreen,
  })),
  "invite-off": lazy(async () => ({
    default: (await import("../features/server/views")).InviteOffScreen,
  })),
  "invite-ended": lazy(async () => ({
    default: (await import("../features/server/views")).InviteEndedScreen,
  })),
  "guest-board": lazy(async () => ({
    default: (await import("../features/server/views")).GuestBoardScreen,
  })),
  "guest-check": lazy(async () => ({
    default: (await import("../features/server/views")).GuestCheckScreen,
  })),
  "guest-ready": lazy(async () => ({
    default: (await import("../features/server/views")).GuestReadyScreen,
  })),
  "post-original": lazy(async () => ({
    default: (await import("../features/server/views")).PostOriginalScreen,
  })),
  "chat-casual": lazy(async () => ({
    default: (await import("../features/chat/views")).ChatCasualScreen,
  })),
  "text-new": lazy(async () => ({
    default: (await import("../features/media/views")).TextNewScreen,
  })),
  video: lazy(async () => ({
    default: (await import("../features/media/views")).VideoScreen,
  })),
  viewers: lazy(async () => ({
    default: (await import("../features/media/views")).ViewersScreen,
  })),
  "block-confirm": lazy(async () => ({
    default: (await import("../features/media/views")).BlockConfirmScreen,
  })),
  blocked: lazy(async () => ({
    default: (await import("../features/media/views")).BlockedScreen,
  })),
  "voice-ready": lazy(async () => ({
    default: (await import("../features/media/views")).VoiceReadyScreen,
  })),
  "voice-delete": lazy(async () => ({
    default: (await import("../features/media/views")).VoiceDeleteScreen,
  })),
  scenario: lazy(async () => ({
    default: (await import("../features/errors/views")).ScenarioScreen,
  })),
  "error-closed": lazy(async () => ({
    default: (await import("../features/errors/views")).ErrorClosedScreen,
  })),
  "error-private": lazy(async () => ({
    default: (await import("../features/errors/views")).ErrorPrivateScreen,
  })),
  "error-friends": lazy(async () => ({
    default: (await import("../features/errors/views")).ErrorFriendsScreen,
  })),
  "error-fix": lazy(async () => ({
    default: (await import("../features/errors/views")).ErrorFixScreen,
  })),
  "error-session": lazy(async () => ({
    default: (await import("../features/errors/views")).ErrorSessionScreen,
  })),
  "error-otp": lazy(async () => ({
    default: (await import("../features/errors/views")).ErrorOtpScreen,
  })),
  "error-voice": lazy(async () => ({
    default: (await import("../features/errors/views")).ErrorVoiceScreen,
  })),
  "error-sync": lazy(async () => ({
    default: (await import("../features/errors/views")).ErrorSyncScreen,
  })),
  "error-upload": lazy(async () => ({
    default: (await import("../features/errors/views")).ErrorUploadScreen,
  })),
  "error-login": lazy(async () => ({
    default: (await import("../features/errors/views")).ErrorLoginScreen,
  })),
  "error-quality": lazy(async () => ({
    default: (await import("../features/errors/views")).ErrorQualityScreen,
  })),
  "error-text": lazy(async () => ({
    default: (await import("../features/errors/views")).ErrorTextScreen,
  })),
  "error-draft": lazy(async () => ({
    default: (await import("../features/errors/views")).ErrorDraftScreen,
  })),
  "error-term": lazy(async () => ({
    default: (await import("../features/errors/views")).ErrorTermScreen,
  })),
};
