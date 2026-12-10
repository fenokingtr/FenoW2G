import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Headphones, ListMusic, Loader2, MessageSquare, Users } from 'lucide-react';
import type { LocalProfile } from '../lib/identity';
import { fileToVttObjectUrl } from '../lib/subtitles';
import { useI18n } from '../i18n/I18nContext';
import { useToast } from '../context/ToastContext';
import { useRoom } from '../hooks/useRoom';
import { useWebRTC } from '../hooks/useWebRTC';
import { MediaStage, type MediaStageHandle } from '../components/player/MediaStage';
import { MediaInputBar } from '../components/player/MediaInputBar';
import { RoomHeader } from '../components/room/RoomHeader';
import { ChatPanel } from '../components/room/ChatPanel';
import { PlaylistPanel } from '../components/room/PlaylistPanel';
import { UsersPanel } from '../components/room/UsersPanel';
import { VoiceVideoBar } from '../components/room/VoiceVideoBar';
import { RoomSettingsModal } from '../components/room/RoomSettingsModal';
import { PasswordGate } from '../components/room/PasswordGate';

type SidebarTab = 'chat' | 'playlist' | 'users' | 'voice';

interface RoomPageProps {
  profile: LocalProfile;
}

export function RoomPage({ profile }: RoomPageProps) {
  const { id: roomId = '' } = useParams();
  const { t } = useI18n();
  const { pushToast } = useToast();

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [activeTab, setActiveTab] = useState<SidebarTab>('chat');
  const [cinemaMode, setCinemaMode] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Local file & subtitle object URLs
  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);
  const [subtitleTrack, setSubtitleTrack] = useState<{ url: string; label: string } | null>(null);

  const stageRef = useRef<MediaStageHandle | null>(null);

  const room = useRoom(roomId, profile, soundEnabled);
  const rtc = useWebRTC(room.socketRef, room.selfSocketId, room.members, room.joinStatus === 'joined');

  // Cleanup blob URLs on unmount
  useEffect(() => {
    return () => {
      if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
      if (subtitleTrack?.url) URL.revokeObjectURL(subtitleTrack.url);
    };
  }, [localVideoUrl, subtitleTrack]);

  if (room.joinStatus === 'password_required') {
    return (
      <PasswordGate
        mode="password"
        errorCode={room.joinError}
        onSubmitPassword={(pw) => room.attemptJoin(pw)}
      />
    );
  }

  if (room.joinStatus === 'locked') {
    return <PasswordGate mode="locked" />;
  }

  if (room.joinStatus === 'kicked') {
    return <PasswordGate mode="kicked" errorCode={room.joinError} />;
  }

  if (room.joinStatus === 'connecting' || !room.settings) {
    return (
      <main className="min-h-[70vh] flex flex-col items-center justify-center gap-3 text-[var(--ink-secondary)]">
        <Loader2 className="w-7 h-7 animate-spin text-[var(--accent)]" />
        <p className="text-sm font-medium">{t('connectingRoom')}</p>
      </main>
    );
  }

  const handleSelectLocalFile = (file: File) => {
    if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    const objUrl = URL.createObjectURL(file);
    setLocalVideoUrl(objUrl);

    // If room is already playing this local file, just bind locally; otherwise announce to room
    if (room.playback?.media?.sourceType !== 'local' || room.playback.media.title !== file.name) {
      room.loadMedia({
        url: `local://${file.name}`,
        resolvedUrl: `local://${file.name}`,
        sourceType: 'local',
        title: file.name,
        autoplay: false
      });
    }
    pushToast(`Yerel dosya hazır: ${file.name}`, 'success');
  };

  const handleSelectSubtitleFile = async (file: File) => {
    try {
      if (subtitleTrack?.url) URL.revokeObjectURL(subtitleTrack.url);
      const track = await fileToVttObjectUrl(file);
      setSubtitleTrack(track);
      pushToast(`Altyazı yüklendi: ${track.label}`, 'success');
    } catch {
      pushToast('Altyazı dosyası okunamadı.', 'error');
    }
  };

  const activeCallCount = room.members.filter((m) => m.voiceState.inCall).length;
  const sourceType = room.playback?.media?.sourceType;
  const supportsSubtitles = sourceType === 'direct' || sourceType === 'hls' || sourceType === 'local';

  const tabs: Array<{ id: SidebarTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'chat', label: t('tabChat'), icon: <MessageSquare className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'playlist', label: t('tabPlaylist'), icon: <ListMusic className="w-3.5 h-3.5 shrink-0" />, badge: room.playlist.length },
    { id: 'users', label: t('tabUsers'), icon: <Users className="w-3.5 h-3.5 shrink-0" />, badge: room.members.length },
    { id: 'voice', label: t('tabVoice'), icon: <Headphones className="w-3.5 h-3.5 shrink-0" />, badge: activeCallCount }
  ];

  return (
    <main className={`${cinemaMode ? 'max-w-[1920px]' : 'max-w-[1560px]'} mx-auto px-3 sm:px-5 py-3 space-y-2.5`}>
      <RoomHeader
        roomId={roomId}
        settings={room.settings}
        memberCount={room.members.length}
        canModerate={room.canModerate}
        cinemaMode={cinemaMode}
        sidebarOpen={sidebarOpen}
        onToggleCinema={() => setCinemaMode((v) => !v)}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        {/* Left/Center: Video Stage & Media Controls */}
        <section
          className={`space-y-2.5 ${
            !sidebarOpen ? 'lg:col-span-12' : cinemaMode ? 'lg:col-span-9' : 'lg:col-span-8'
          }`}
        >
          <MediaInputBar
            canControl={room.canControl}
            isScreenSharing={rtc.isScreenSharing}
            supportsSubtitles={supportsSubtitles}
            onPlayMedia={(payload) =>
              room.loadMedia(payload, (res) => {
                if (!res.ok) pushToast(res.error || 'Video yüklenemedi', 'error');
              })
            }
            onQueueMedia={(payload) =>
              room.addToPlaylist(payload, (res) => {
                if (res.ok) pushToast('Sıraya eklendi', 'success');
                else pushToast(res.error || 'Sıraya eklenemedi', 'error');
              })
            }
            onSelectLocalFile={handleSelectLocalFile}
            onSelectSubtitleFile={(file) => void handleSelectSubtitleFile(file)}
            onStartScreenShare={() => void rtc.startScreenShare()}
            onStopScreenShare={rtc.stopScreenShare}
          />

          <MediaStage
            ref={stageRef}
            playback={room.playback}
            canControl={room.canControl}
            connected={room.connected}
            rttMs={room.rttMs}
            clockOffsetMs={room.clockOffsetMs}
            reactions={room.reactions}
            localVideoUrl={localVideoUrl}
            subtitleTrack={subtitleTrack}
            localScreenStream={rtc.localScreenStream}
            remoteScreenStream={rtc.remoteScreenStream}
            isScreenSharing={rtc.isScreenSharing}
            onCommand={room.sendPlaybackCommand}
            onNextTrack={room.nextTrack}
            onResync={room.resyncNow}
            onSendReaction={room.sendReaction}
            onPickLocalFile={handleSelectLocalFile}
          />
        </section>

        {/* Right: Collapsible Multi-Tab Sidebar (Chat / Playlist / Members / Voice-Cam) */}
        {sidebarOpen && (
          <aside
            className={`surface rounded-2xl overflow-hidden flex flex-col h-[520px] lg:h-[calc(100vh-126px)] lg:sticky lg:top-16 ${
              cinemaMode ? 'lg:col-span-3' : 'lg:col-span-4'
            }`}
          >
            {/* Sidebar Tab Bar */}
            <div className="grid grid-cols-4 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-2.5 px-1 text-[11px] font-semibold flex items-center justify-center gap-1 border-b-2 transition whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'border-[var(--accent)] text-[var(--ink-primary)] bg-[var(--bg-surface)]'
                      : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {typeof tab.badge === 'number' && tab.badge > 0 && (
                    <span className="text-[10px] font-mono-code px-1 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                      {tab.badge}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Tab Content */}
            <div className="flex-1 min-h-0 flex flex-col">
              {activeTab === 'chat' && (
                <ChatPanel
                  messages={room.messages}
                  selfToken={profile.clientToken}
                  selfUsername={profile.username}
                  isMuted={Boolean(room.selfMember?.muted)}
                  canClosePoll={room.canModerate}
                  typingUsers={room.typingUsers}
                  activePoll={room.activePoll}
                  soundEnabled={soundEnabled}
                  onToggleSound={() => setSoundEnabled((v) => !v)}
                  onSendMessage={room.sendChat}
                  onTyping={room.sendTyping}
                  onSeekTo={(sec) => stageRef.current?.seekToSeconds(sec)}
                  onCreatePoll={room.createPoll}
                  onVotePoll={room.votePoll}
                  onClosePoll={room.closePoll}
                />
              )}

              {activeTab === 'playlist' && (
                <PlaylistPanel
                  playlist={room.playlist}
                  history={room.history}
                  loopMode={room.settings.loopMode}
                  shuffle={room.settings.shuffle}
                  canControl={room.canControl}
                  canModerate={room.canModerate}
                  onPlayItem={room.playPlaylistItem}
                  onRemoveItem={room.removeFromPlaylist}
                  onReorder={room.reorderPlaylist}
                  onClear={room.clearPlaylist}
                  onReplayHistory={(item) =>
                    room.loadMedia({
                      url: item.url,
                      resolvedUrl: item.resolvedUrl,
                      sourceType: item.sourceType,
                      mediaId: item.mediaId,
                      title: item.title,
                      thumbnail: item.thumbnail,
                      channel: item.channel
                    })
                  }
                  onChangeLoop={(mode) => room.updateRoomSettings({ loopMode: mode })}
                  onToggleShuffle={() => room.updateRoomSettings({ shuffle: !room.settings?.shuffle })}
                />
              )}

              {activeTab === 'users' && (
                <UsersPanel
                  members={room.members}
                  selfSocketId={room.selfSocketId}
                  isHost={room.isHost}
                  canModerate={room.canModerate}
                  onSetRole={room.setMemberRole}
                  onTransferHost={room.transferHost}
                  onToggleMute={room.toggleMute}
                  onKick={room.kickMember}
                />
              )}

              {activeTab === 'voice' && (
                <VoiceVideoBar
                  members={room.members}
                  selfMember={room.selfMember}
                  inCall={rtc.inCall}
                  micOn={rtc.micOn}
                  camOn={rtc.camOn}
                  pttEnabled={rtc.pttEnabled}
                  localCallStream={rtc.localCallStream}
                  localSpeaking={rtc.localSpeaking}
                  remotePeers={rtc.remotePeers}
                  onJoinCall={(withVideo) => void rtc.joinCall(withVideo)}
                  onLeaveCall={rtc.leaveCall}
                  onToggleMic={rtc.toggleMic}
                  onToggleCam={() => void rtc.toggleCam()}
                  onTogglePtt={() => rtc.setPttEnabled((v) => !v)}
                  onSetPeerVolume={rtc.setPeerVolume}
                />
              )}
            </div>
          </aside>
        )}
      </div>

      {settingsOpen && (
        <RoomSettingsModal
          settings={room.settings}
          isHost={room.isHost}
          onSave={(patch) =>
            room.updateRoomSettings(patch, (res) => {
              if (res.ok) pushToast('Oda ayarları güncellendi', 'success');
              else pushToast(res.error || 'Ayarlar güncellenemedi', 'error');
            })
          }
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </main>
  );
}
