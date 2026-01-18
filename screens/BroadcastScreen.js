import React, { useState, useEffect, useRef, useCallback } from "react";
import { View, Text, Button, Alert, StyleSheet, AppState, Platform, TextInput, ScrollView } from "react-native";
import { LiveKitRoom, AudioSession, RoomEvent } from "@livekit/react-native";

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

  // ✅ NEW: Separate messaging connection
  const [messagingToken, setMessagingToken] = useState(null);
  const [messagingConnected, setMessagingConnected] = useState(false);
  const [messageInput, setMessageInput] = useState("");
  const [sentMessages, setSentMessages] = useState([]);

  const roomRef = useRef(null);
  const messagingRoomRef = useRef(null);
  const handlersAttachedRef = useRef(false);
  const messagingHandlersRef = useRef(false);
  const appStateRef = useRef("active");

  useEffect(() => {
    AudioSession.startAudioSession();

    const subscription = AppState.addEventListener("change", handleAppStateChange);

    return () => {
      subscription.remove();
      AudioSession.stopAudioSession();
    };
  }, []);

  const handleAppStateChange = useCallback(
    (state) => {
      appStateRef.current = state;
      console.log(`[Broadcaster] App state: ${state}`);

      if (state === "background" && broadcasting) {
        console.log("[Broadcaster] App backgrounded - stopping broadcast");
        stopBroadcast();
      }
    },
    [broadcasting]
  );

  // ✅ GET TOKEN FOR BROADCASTING
  const getToken = async () => {
    try {
      console.log(`[Broadcaster] Requesting token from: ${SERVER_URL}/get-room-token`);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const res = await fetch(`${SERVER_URL}/get-room-token`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          roomName: ROOM_NAME,
          identity: `imam_${Date.now()}_${Platform.OS}`,
          canPublishAudio: true,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        throw new Error(`HTTP error! status: ${res.status}`);
      }

      const data = await res.json();

      if (data.token) return data.token;
      throw new Error("No token received");
    } catch (error) {
      console.error("[Token Error]", error);

      let errorMessage = error.message;

      if (error.name === "AbortError") {
        errorMessage = "Request timeout. Please check server connection.";
      } else if (error.message.includes("Network request failed")) {
        errorMessage =
          "Network error. Please check:\n1. Server is running\n2. Correct IP address\n3. No firewall blocking";
      }

      throw new Error(errorMessage);
    }
  };

  // ✅ GET TOKEN FOR MESSAGING (SEPARATE)
  const getMessagingToken = async () => {
    try {
      console.log(`[Broadcaster] Requesting messaging token from: ${SERVER_URL}/get-room-token`);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const res = await fetch(`${SERVER_URL}/get-room-token`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          roomName: ROOM_NAME,
          identity: `broadcaster_msg_${Date.now()}_${Platform.OS}`,
          canPublishAudio: true,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        throw new Error(`HTTP error! status: ${res.status}`);
      }

      const data = await res.json();

      if (data.token) return data.token;
      throw new Error("No token received");
    } catch (error) {
      console.error("[Messaging Token Error]", error);
      throw error;
    }
  };

  // ✅ START BROADCAST (AUDIO ONLY)
  const startBroadcast = async () => {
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

  // ✅ CONNECT TO MESSAGING (INDEPENDENT)
  const connectMessaging = async () => {
    try {
      setMessagingConnected(false);
      console.log("[Broadcaster] Connecting to messaging...");
      const msgToken = await getMessagingToken();
      setMessagingToken(msgToken);
      setMessagingConnected(true);
      console.log("[Broadcaster] Messaging connected");
    } catch (err) {
      Alert.alert("Error", "Failed to connect messaging: " + err.message);
      setMessagingConnected(false);
    }
  };

  // ✅ DISCONNECT MESSAGING
  const disconnectMessaging = () => {
    try {
      if (messagingRoomRef.current) {
        messagingRoomRef.current.disconnect();
        messagingRoomRef.current = null;
      }
    } catch (e) {
      console.error("Error disconnecting messaging:", e);
    }

    messagingHandlersRef.current = false;
    setMessagingConnected(false);
    setMessagingToken(null);
    setSentMessages([]);
  };

  // ✅ STOP BROADCAST (AUDIO ONLY)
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

  // ✅ SEND MESSAGE using Text Streams
  const sendMessage = async () => {
    if (!messageInput.trim()) return;

    if (!roomRef.current || !roomRef.current.localParticipant) {
      Alert.alert("Error", "Not connected to broadcast");
      return;
    }

    try {
      await roomRef.current.localParticipant.sendText(messageInput, {
        topic: 'chat',
      });

      setSentMessages([
        ...sentMessages,
        { text: messageInput, timestamp: Date.now() },
      ]);

      setMessageInput("");
      console.log("[Broadcaster] Message sent:", messageInput);
    } catch (err) {
      console.error("Error sending message:", err);
      Alert.alert("Error", "Failed to send message");
    }
  };

  // ✅ BROADCAST CONNECTED
  const onConnected = useCallback((room) => {
    console.log("[Broadcaster] Connected to room");

    if (!room) return;

    roomRef.current = room;
    setStatus("🔴 LIVE - Broadcasting");

    if (!handlersAttachedRef.current && room) {
      handlersAttachedRef.current = true;

      const updateCount = () => {
        if (room?.remoteParticipants) {
          const count = room.remoteParticipants.size;
          setListenerCount(count);
          console.log(`[Broadcaster] Listeners: ${count}`);
        }
      };

      updateCount();

       // Register to receive text streams
      room.registerTextStreamHandler('chat', (reader, participantInfo) => {
        console.log("[Broadcaster] Received text from:", participantInfo.identity);
        
        reader.readAll().then((text) => {
          console.log("[Broadcaster] Full message:", text);
          // You can display received messages if needed
        });
      });
      room.on(RoomEvent.ParticipantConnected, updateCount);
      room.on(RoomEvent.ParticipantDisconnected, updateCount);
      room.on(RoomEvent.ConnectionStateChanged, (state) => {
        console.log(`[Broadcaster] Connection state: ${state}`);
        if (state === "disconnected" || state === "failed") stopBroadcast();
      });
    }
  }, []);

  // ✅ MESSAGING CONNECTED
  const onMessagingConnected = useCallback((room) => {
    console.log("[Broadcaster] Connected to messaging room");

    if (!room) return;

    messagingRoomRef.current = room;

    if (!messagingHandlersRef.current && room) {
      messagingHandlersRef.current = true;
      console.log("[Broadcaster] Messaging handlers attached");

      room.on(RoomEvent.ConnectionStateChanged, (state) => {
        console.log(`[Broadcaster] Messaging connection state: ${state}`);
        if (state === "disconnected" || state === "failed") {
          disconnectMessaging();
        }
      });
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
        <Text>Status: {status}</Text>
        {broadcasting && <Text>👥 Listeners: {listenerCount}</Text>}
      </View>

      {/* ✅ BROADCAST SECTION */}
      {!broadcasting ? (
        <View style={styles.section}>
          <Button title="START BROADCAST" onPress={startBroadcast} />
          <Text style={styles.warning}>⚠️ Keep app in foreground while broadcasting</Text>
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
              onConnected={onConnected}
              onDisconnected={onDisconnected}
            />
          )}

          <Button title="STOP BROADCAST" onPress={stopBroadcast} color="red" />
        </>
      )}

      {/* ✅ MESSAGING SECTION (INDEPENDENT) */}
      <View style={styles.messagingSection}>
        <Text style={styles.messagingTitle}>💬 Send Message</Text>

        {messagingConnected && messagingToken && (
          <LiveKitRoom
            key={`messaging-room-${messagingToken}`}
            serverUrl={LIVEKIT_URL}
            token={messagingToken}
            connect={true}
            audio={false}
            video={false}
            onConnected={onMessagingConnected}
          />
        )}

        {!messagingConnected ? (
          <Button
            title="Connect Messaging"
            onPress={connectMessaging}
            color="#2196F3"
          />
        ) : (
          <>
            <View style={styles.inputGroup}>
              <TextInput
                style={styles.input}
                placeholder="Type your message..."
                value={messageInput}
                onChangeText={setMessageInput}
                editable={messagingConnected}
              />

              <Button
                title="Send"
                onPress={sendMessage}
                disabled={!messageInput.trim() || !messagingConnected}
                color="#4CAF50"
              />
            </View>

            <Button
              title="Disconnect Messaging"
              onPress={disconnectMessaging}
              color="#f44336"
            />

            {/* Display sent messages */}
            {sentMessages.length > 0 && (
              <View style={styles.messagesContainer}>
                <Text style={styles.messagesTitle}>📤 Sent: {sentMessages.length}</Text>
                <ScrollView style={styles.messagesList}>
                  {sentMessages.map((msg, idx) => (
                    <View key={idx} style={styles.messageBox}>
                      <Text style={styles.messageText}>{msg.text}</Text>
                      <Text style={styles.messageTime}>
                        {new Date(msg.timestamp).toLocaleTimeString()}
                      </Text>
                    </View>
                  ))}
                </ScrollView>
              </View>
            )}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: "#f5f5f5" },
  title: { fontSize: 20, fontWeight: "bold", marginBottom: 10 },
  infoBox: { marginVertical: 10, backgroundColor: "#fff", padding: 10, borderRadius: 8 },
  section: { marginVertical: 10 },
  warning: { fontSize: 12, color: "#ff9800", marginTop: 8 },
  messagingSection: {
    flex: 1,
    marginVertical: 15,
    backgroundColor: "#fff",
    padding: 12,
    borderRadius: 8,
  },
  messagingTitle: { fontSize: 14, fontWeight: "bold", marginBottom: 10 },
  inputGroup: { marginBottom: 10 },
  input: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 6,
    padding: 10,
    marginBottom: 10,
    fontSize: 13,
  },
  messagesContainer: {
    flex: 1,
    marginTop: 15,
  },
  messagesTitle: { fontSize: 12, fontWeight: "bold", marginBottom: 8 },
  messagesList: { maxHeight: 150 },
  messageBox: {
    backgroundColor: "#e3f2fd",
    padding: 8,
    borderRadius: 6,
    marginBottom: 6,
    borderLeftWidth: 3,
    borderLeftColor: "#2196F3",
  },
  messageText: { fontSize: 12, color: "#333" },
  messageTime: { fontSize: 10, color: "#999", marginTop: 3 },
});