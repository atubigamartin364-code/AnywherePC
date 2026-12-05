package com.dwsetechnologies.anywherepc;

import android.content.Context;
import android.content.Intent;
import android.media.projection.MediaProjection;
import org.webrtc.*;

/** Owner-consented MediaProjection source plus native WebRTC sender. */
public final class AndroidWebRtcCapture {
    public interface AnswerCallback { void onAnswer(String sdp, String error); }
    private PeerConnectionFactory factory;
    private ScreenCapturerAndroid capturer;
    private SurfaceTextureHelper textureHelper;
    private VideoSource videoSource;
    private VideoTrack videoTrack;
    private EglBase eglBase;
    private PeerConnection peerConnection;
    private AnswerCallback pendingAnswer;
    private boolean answerDelivered;
    private final java.util.List<IceCandidate> pendingRemoteIce = new java.util.ArrayList<>();
    private Runnable stoppedCallback;

    public synchronized VideoTrack start(Context context, int resultCode, Intent permissionData, Runnable onStopped) {
        if (videoTrack != null) return videoTrack;
        if (permissionData == null) throw new IllegalArgumentException("Missing MediaProjection consent data");
        if (resultCode != android.app.Activity.RESULT_OK) throw new IllegalArgumentException("MediaProjection permission was not granted");
        stoppedCallback = onStopped;
        Context app = context.getApplicationContext();
        PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(app).createInitializationOptions());
        eglBase = EglBase.create();
        factory = PeerConnectionFactory.builder().createPeerConnectionFactory();
        capturer = new ScreenCapturerAndroid(permissionData, new MediaProjection.Callback() {
            @Override public void onStop() {
                Runnable callback;
                synchronized (AndroidWebRtcCapture.this) { callback = stoppedCallback; stoppedCallback = null; }
                stop();
                if (callback != null) callback.run();
            }
        });
        textureHelper = SurfaceTextureHelper.create("AnywherePC-ScreenCapture", eglBase.getEglBaseContext());
        videoSource = factory.createVideoSource(true);
        capturer.initialize(textureHelper, app, videoSource.getCapturerObserver());
        capturer.startCapture(1280, 720, 15);
        videoTrack = factory.createVideoTrack("anywherepc-screen", videoSource);
        videoTrack.setEnabled(true);
        return videoTrack;
    }

    /** Accepts an offer only after Android's visible MediaProjection consent flow has started. */
    public synchronized void connectToOffer(String offerSdp, AnswerCallback callback) {
        if (videoTrack == null || factory == null) {
            callback.onAnswer(null, "Approve Android screen capture before connecting.");
            return;
        }
        if (peerConnection != null) {
            callback.onAnswer(null, "A native WebRTC session is already active.");
            return;
        }
        pendingAnswer = callback;
        answerDelivered = false;
        PeerConnection.RTCConfiguration config = new PeerConnection.RTCConfiguration(java.util.Arrays.asList(
            PeerConnection.IceServer.builder("stun:stun.l.google.com:19302").createIceServer()
        ));
        peerConnection = factory.createPeerConnection(config, new PeerConnection.Observer() {
            @Override public void onSignalingChange(PeerConnection.SignalingState state) {}
            @Override public void onIceConnectionChange(PeerConnection.IceConnectionState state) {}
            @Override public void onStandardizedIceConnectionChange(PeerConnection.IceConnectionState state) {}
            @Override public void onConnectionChange(PeerConnection.PeerConnectionState state) {}
            @Override public void onIceConnectionReceivingChange(boolean receiving) {}
            @Override public void onIceGatheringChange(PeerConnection.IceGatheringState state) {
                if (state == PeerConnection.IceGatheringState.COMPLETE) deliverAnswer();
            }
            @Override public void onIceCandidate(IceCandidate candidate) {}
            @Override public void onIceCandidatesRemoved(IceCandidate[] candidates) {}
            @Override public void onSelectedCandidatePairChanged(PeerConnection.CandidatePairChangeEvent event) {}
            @Override public void onAddStream(MediaStream stream) {}
            @Override public void onRemoveStream(MediaStream stream) {}
            @Override public void onDataChannel(DataChannel channel) {}
            @Override public void onRenegotiationNeeded() {}
            @Override public void onAddTrack(RtpReceiver receiver, MediaStream[] streams) {}
            @Override public void onTrack(RtpTransceiver transceiver) {}
        });
        if (peerConnection == null) {
            deliverError("Could not create native WebRTC connection.");
            return;
        }
        peerConnection.addTrack(videoTrack, java.util.Collections.singletonList("anywherepc-screen-stream"));
        peerConnection.setRemoteDescription(new SdpObserverAdapter() {
            @Override public void onSetSuccess() {
                PeerConnection pc;
                synchronized (AndroidWebRtcCapture.this) {
                    pc = peerConnection;
                    if (pc != null) {
                        for (IceCandidate candidate : pendingRemoteIce) pc.addIceCandidate(candidate);
                        pendingRemoteIce.clear();
                    }
                }
                if (pc == null) return;
                pc.createAnswer(new SdpObserverAdapter() {
                    @Override public void onCreateSuccess(SessionDescription answer) {
                        PeerConnection active;
                        synchronized (AndroidWebRtcCapture.this) { active = peerConnection; }
                        if (active != null) active.setLocalDescription(new SdpObserverAdapter() {
                            @Override public void onSetSuccess() { if (active.iceGatheringState() == PeerConnection.IceGatheringState.COMPLETE) deliverAnswer(); }
                            @Override public void onSetFailure(String error) { deliverError(error); }
                        }, answer);
                    }
                    @Override public void onCreateFailure(String error) { deliverError(error); }
                }, new MediaConstraints());
            }
            @Override public void onSetFailure(String error) { deliverError(error); }
        }, new SessionDescription(SessionDescription.Type.OFFER, offerSdp));
    }

    private synchronized void deliverAnswer() {
        if (answerDelivered || pendingAnswer == null || peerConnection == null) return;
        SessionDescription local = peerConnection.getLocalDescription();
        if (local == null) return;
        answerDelivered = true;
        AnswerCallback callback = pendingAnswer; pendingAnswer = null;
        callback.onAnswer(local.description, null);
    }

    private synchronized void deliverError(String error) {
        if (pendingAnswer == null) return;
        AnswerCallback callback = pendingAnswer; pendingAnswer = null;
        callback.onAnswer(null, error == null ? "Native WebRTC negotiation failed." : error);
        if (peerConnection != null) { peerConnection.close(); peerConnection = null; }
    }

    public synchronized void addRemoteIce(String sdpMid, int sdpMLineIndex, String candidate) {
        if (candidate == null || candidate.isEmpty()) return;
        IceCandidate ice = new IceCandidate(sdpMid, sdpMLineIndex, candidate);
        if (peerConnection == null || peerConnection.getRemoteDescription() == null) pendingRemoteIce.add(ice);
        else peerConnection.addIceCandidate(ice);
    }

    public synchronized boolean isRunning() { return videoTrack != null; }
    public synchronized VideoTrack getVideoTrack() { return videoTrack; }

    public synchronized void stop() {
        pendingAnswer = null;
        pendingRemoteIce.clear();
        if (peerConnection != null) { peerConnection.close(); peerConnection.dispose(); peerConnection = null; }
        try { if (capturer != null) capturer.stopCapture(); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        if (capturer != null) { capturer.dispose(); capturer = null; }
        if (videoTrack != null) { videoTrack.dispose(); videoTrack = null; }
        if (videoSource != null) { videoSource.dispose(); videoSource = null; }
        if (textureHelper != null) { textureHelper.dispose(); textureHelper = null; }
        if (factory != null) { factory.dispose(); factory = null; }
        if (eglBase != null) { eglBase.release(); eglBase = null; }
        stoppedCallback = null;
    }

    private abstract static class SdpObserverAdapter implements SdpObserver {
        @Override public void onCreateSuccess(SessionDescription description) {}
        @Override public void onSetSuccess() {}
        @Override public void onCreateFailure(String error) {}
        @Override public void onSetFailure(String error) {}
    }
}
