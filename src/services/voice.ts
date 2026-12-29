import type { VoicePeer } from '../shared/types';
import type { RealtimeClient } from './realtime';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export class VoiceChatManager {
  private client: RealtimeClient;
  private selfId: string;
  private localStream: MediaStream | null = null;
  private peers = new Map<string, RTCPeerConnection>();
  private audioEls = new Map<string, HTMLAudioElement>();
  private activeChannel: string | null = null;
  private muted = false;
  private audioCtx: AudioContext | null = null;
  private speakingInterval: number | null = null;
  private wasSpeaking = false;

  constructor(client: RealtimeClient, selfId: string) {
    this.client = client;
    this.selfId = selfId;
  }

  public async join(channel: string): Promise<{ ok: boolean; error?: string }> {
    try {
      this.leave();
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      this.activeChannel = channel;
      this.muted = false;
      this.startSpeakingMonitor();
      this.client.send({ type: 'voice:join', channel, muted: false });
      return { ok: true };
    } catch {
      return { ok: false, error: "Mikrofonga ruxsat berilmadi yoki qurilma topilmadi." };
    }
  }

  public leave() {
    if (this.speakingInterval !== null) {
      window.clearInterval(this.speakingInterval);
      this.speakingInterval = null;
    }
    this.audioCtx?.close().catch(() => {});
    this.audioCtx = null;
    this.peers.forEach((pc) => pc.close());
    this.peers.clear();
    this.audioEls.forEach((el) => {
      el.pause();
      el.srcObject = null;
    });
    this.audioEls.clear();
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.localStream = null;
    if (this.activeChannel) {
      this.client.send({ type: 'voice:leave', channel: this.activeChannel });
      this.activeChannel = null;
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    this.localStream?.getAudioTracks().forEach((t) => (t.enabled = !this.muted));
    if (this.activeChannel) {
      this.client.send({ type: 'voice:state', channel: this.activeChannel, muted: this.muted, speaking: false });
    }
    return this.muted;
  }

  public syncPeers(channel: string, peerList: VoicePeer[]) {
    if (this.activeChannel !== channel || !this.localStream) return;
    const validIds = new Set(peerList.map((p) => p.playerId));

    // Close stale connections
    this.peers.forEach((pc, id) => {
      if (!validIds.has(id)) {
        pc.close();
        this.peers.delete(id);
        const el = this.audioEls.get(id);
        if (el) {
          el.pause();
          el.srcObject = null;
          this.audioEls.delete(id);
        }
      }
    });

    // Initiate offers deterministically (higher ID calls lower ID to avoid glare)
    for (const p of peerList) {
      if (p.playerId === this.selfId) continue;
      if (!this.peers.has(p.playerId) && this.selfId > p.playerId) {
        void this.createOffer(channel, p.playerId);
      }
    }
  }

  private getOrCreatePC(channel: string, targetId: string): RTCPeerConnection {
    let pc = this.peers.get(targetId);
    if (pc) return pc;

    pc = new RTCPeerConnection(RTC_CONFIG);
    this.peers.set(targetId, pc);

    this.localStream?.getTracks().forEach((track) => {
      pc!.addTrack(track, this.localStream!);
    });

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.client.send({
          type: 'voice:signal',
          channel,
          targetId,
          signalType: 'ice',
          payload: e.candidate,
        });
      }
    };

    pc.ontrack = (e) => {
      let el = this.audioEls.get(targetId);
      if (!el) {
        el = document.createElement('audio');
        el.autoplay = true;
        this.audioEls.set(targetId, el);
      }
      el.srcObject = e.streams[0];
      void el.play().catch(() => {});
    };

    return pc;
  }

  private async createOffer(channel: string, targetId: string) {
    const pc = this.getOrCreatePC(channel, targetId);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.client.send({
      type: 'voice:signal',
      channel,
      targetId,
      signalType: 'offer',
      payload: offer,
    });
  }

  public async handleSignal(channel: string, fromId: string, signalType: 'offer' | 'answer' | 'ice', payload: unknown) {
    if (this.activeChannel !== channel || !this.localStream) return;
    const pc = this.getOrCreatePC(channel, fromId);
    try {
      if (signalType === 'offer') {
        await pc.setRemoteDescription(new RTCSessionDescription(payload as RTCSessionDescriptionInit));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.client.send({
          type: 'voice:signal',
          channel,
          targetId: fromId,
          signalType: 'answer',
          payload: answer,
        });
      } else if (signalType === 'answer') {
        await pc.setRemoteDescription(new RTCSessionDescription(payload as RTCSessionDescriptionInit));
      } else if (signalType === 'ice') {
        await pc.addIceCandidate(new RTCIceCandidate(payload as RTCIceCandidateInit));
      }
    } catch {
      // ignore transient ICE race
    }
  }

  private startSpeakingMonitor() {
    if (!this.localStream) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioCtx();
      const source = this.audioCtx.createMediaStreamSource(this.localStream);
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      this.speakingInterval = window.setInterval(() => {
        if (!this.activeChannel || this.muted) {
          if (this.wasSpeaking && this.activeChannel) {
            this.wasSpeaking = false;
            this.client.send({ type: 'voice:state', channel: this.activeChannel, speaking: false });
          }
          return;
        }
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        const speaking = avg > 22;
        if (speaking !== this.wasSpeaking) {
          this.wasSpeaking = speaking;
          this.client.send({ type: 'voice:state', channel: this.activeChannel, speaking });
        }
      }, 180);
    } catch {
      // analyser unavailable
    }
  }
}
