// BroadcasterApp - App.js
import React, { useState, useEffect, useRef, useCallback } from "react";
import { View, Text, Button, Alert, StyleSheet, AppState } from "react-native";
import { LiveKitRoom, AudioSession, RoomEvent } from "@livekit/react-native";

//const SERVER_IP = "192.168.1.9";
//const LIVEKIT_URL = "wss://adhanbroadcast-kfhxv32j.livekit.cloud";
//const ROOM_NAME = "furqan_room";

// Replace with:
import { Platform } from "react-native";

const IS_DEV = __DEV__ || __DEV__ === undefined;
const SERVER_IP = "192.168.1.9";
const SERVER_PORT = 4000;
const SERVER_URL = `http://${SERVER_IP}:${SERVER_PORT}`;
const LIVEKIT_URL = "wss://adhanbroadcast-kfhxv32j.livekit.cloud";
const ROOM_NAME = "furqan_room";


export default function BroadcasterApp() {
  const [token, setToken] = useState(null);
  const [broadcasting, setBroadcasting] = useState(false);
  const [status, setStatus] = useState("Ready to Broadcast");
  const [listenerCount, setListenerCount] = useState(0);

  const roomRef = useRef(null);
  const handlersAttachedRef = useRef(false);
  const appStateRef = useRef("active");

  useEffect(() => {
    AudioSession.startAudioSession();

    // Listen for app state changes
    const subscription = AppState.addEventListener("change", handleAppStateChange);

    return () => {
      subscription.remove();
      AudioSession.stopAudioSession();
    };
  }, []);

  const handleAppStateChange = useCallback((state) => {
    appStateRef.current = state;
    console.log(`[Broadcaster] App state: ${state}`);

    // If app goes to background while broadcasting, stop broadcast
    if (state === "background" && broadcasting) {
      console.log("[Broadcaster] App backgrounded - stopping broadcast");
      stopBroadcast();
    }
  }, [broadcasting]);

  const getToken = async () => {
    try {
      console.log(`[Broadcaster] Requesting token from: ${SERVER_URL}/get-room-token`);
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      
      const res = await fetch(`${SERVER_URL}/get-room-token`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({
          roomName: ROOM_NAME,
          identity: `imam_${Date.now()}_${Platform.OS}`,
          canPublishAudio: true
        }),
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (!res.ok) {
        throw new Error(`HTTP error! status: ${res.status}`);
      }
      
      const data = await res.json();
      if (data.token) {
        return data.token;
      } else {
        throw new Error("No token received");
      }
    } catch (error) {
      console.error("[Token Error]", error);
      
      let errorMessage = error.message;
      if (error.name === 'AbortError') {
        errorMessage = "Request timeout. Please check server connection.";
      } else if (error.message.includes('Network request failed')) {
        errorMessage = "Network error. Please check:\n1. Server is running\n2. Correct IP address\n3. No firewall blocking";
      }
      
      throw new Error(errorMessage);
    }
  };

  const startBroadcast = async () => {
    // Only allow if app is in foreground
    if (appStateRef.current !== "active") {
      Alert.alert("Error", "Broadcaster must stay in foreground");
      return;
    }

    try {
      setStatus("Requesting token...");
      const tk = await getToken();
      setToken(tk);
      setBroadcasting(true);
      setStatus("Connecting...");
    } catch (err) {
      Alert.alert("Error", err.message);
      setStatus("Ready to Broadcast");
      setBroadcasting(false);
    }
  };

  const stopBroadcast = () => {
    try {
      if (roomRef.current) {
        roomRef.current.disconnect();
        roomRef.current = null;
      }
    } catch (e) {
      console.error("Error disconnecting:", e);
    }

    handlersAttachedRef.current = false;
    setBroadcasting(false);
    setToken(null);
    setListenerCount(0);
    setStatus("Ready to Broadcast");
  };

  const onConnected = useCallback((room) => {
    console.log("[Broadcaster] Connected to room");

    if (!room) {
      console.warn("[Broadcaster] Room object is null");
      return;
    }

    roomRef.current = room;
    setStatus("🔴 LIVE - Broadcasting");

    if (!handlersAttachedRef.current && room) {
      handlersAttachedRef.current = true;
      console.log("[Broadcaster] Attaching event handlers");

      try {
        const updateCount = () => {
          if (room && room.remoteParticipants) {
            const count = room.remoteParticipants.size;
            setListenerCount(count);
            console.log(`[Broadcaster] Listeners: ${count}`);
          }
        };

        updateCount();

        if (room.on) {
          room.on(RoomEvent.ParticipantConnected, (participant) => {
            console.log(`[Broadcaster] Listener joined: ${participant?.identity}`);
            updateCount();
          });

          room.on(RoomEvent.ParticipantDisconnected, (participant) => {
            console.log(`[Broadcaster] Listener left: ${participant?.identity}`);
            updateCount();
          });

          room.on(RoomEvent.ConnectionStateChanged, (state) => {
            console.log(`[Broadcaster] Connection state: ${state}`);
            if (state === "disconnected" || state === "failed") {
              stopBroadcast();
            }
          });
        }
      } catch (error) {
        console.error("[Broadcaster] Error attaching handlers:", error);
      }
    }
  }, []);

  const onDisconnected = useCallback(() => {
    console.log("[Broadcaster] Disconnected");
    roomRef.current = null;
    handlersAttachedRef.current = false;
    setStatus("Broadcast Stopped");
    setBroadcasting(false);
    setToken(null);
    setListenerCount(0);
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>🎤 Adhan Broadcaster</Text>

      <View style={styles.infoBox}>
        <Text style={styles.infoText}>Status: {status}</Text>
        {broadcasting && <Text style={styles.listenersText}>👥 Listeners: {listenerCount}</Text>}
      </View>

      {!broadcasting ? (
        <View style={styles.buttonContainer}>
          <Button
            title="START BROADCAST"
            onPress={startBroadcast}
            color="#4CAF50"
          />
          <Text style={styles.warningText}>⚠️ Keep app in foreground while broadcasting</Text>
        </View>
      ) : (
        <>
          {token && (
            <LiveKitRoom
              key={`room-${token}`}
              serverUrl={LIVEKIT_URL}
              token={token}
              connect={true}
              audio={true}
              video={false}
              options={{
                publishDefaults: {
                  simulcast: false,
                  audioCodec: "opus",
                  audioBitrate: 128000
                },
                autoSubscribe: true,
                reconnectPolicy: {
                  nextRetryDelayInMs: () => 100,  // ← Make it a function
                  maxRetries: 15
                }
              }}
              onConnected={onConnected}
              onDisconnected={onDisconnected}
            />
          )}

          <View style={styles.buttonContainer}>
            <Button
              title="STOP BROADCAST"
              onPress={stopBroadcast}
              color="#f44336"
            />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 20,
    justifyContent: "space-around",
    backgroundColor: "#f5f5f5"
  },
  title: {
    fontSize: 28,
    fontWeight: "bold",
    textAlign: "center",
    color: "#333",
    marginBottom: 30
  },
  infoBox: {
    backgroundColor: "#fff",
    padding: 20,
    borderRadius: 12,
    marginBottom: 20,
    borderLeftWidth: 5,
    borderLeftColor: "#FF5722",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3
  },
  infoText: {
    fontSize: 16,
    color: "#333",
    fontWeight: "500",
    marginBottom: 10
  },
  listenersText: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#4CAF50"
  },
  buttonContainer: {
    marginVertical: 20
  },
  warningText: {
    marginTop: 10,
    fontSize: 12,
    color: "#FF5722",
    textAlign: "center",
    fontWeight: "500"
  }
});