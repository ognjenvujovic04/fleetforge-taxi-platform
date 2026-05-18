package com.ognjen.fleetforge.utils;

import android.util.Log;

import androidx.lifecycle.MutableLiveData;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonDeserializer;
import com.ognjen.fleetforge.BuildConfig;
import com.ognjen.fleetforge.dtos.ChatMessageResponseDTO;
import com.ognjen.fleetforge.dtos.NotificationDTO;
import com.ognjen.fleetforge.dtos.SendMessageDTO;
import com.ognjen.fleetforge.dtos.location.DriverLocationUpdateMessage;
import com.ognjen.fleetforge.dtos.location.RideLocationUpdateMessage;
import com.ognjen.fleetforge.model.VehicleLocation;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

import io.reactivex.android.schedulers.AndroidSchedulers;
import io.reactivex.disposables.CompositeDisposable;
import io.reactivex.disposables.Disposable;
import io.reactivex.schedulers.Schedulers;
import ua.naiksoftware.stomp.Stomp;
import ua.naiksoftware.stomp.StompClient;
import ua.naiksoftware.stomp.dto.StompHeader;

public class WebSocketManager {
    private static final String TAG = "WebSocketManager";
    private static WebSocketManager instance;

    private StompClient stomp;
    private static final String serverUrl = "ws://" + BuildConfig.IP_ADDR + ":8080/ws/websocket";

    private CompositeDisposable compositeDisposable;
    private CompositeDisposable locationDisposables;

    private final Map<Long, Disposable> rideLocationSubscriptions = new HashMap<>();
    private Disposable fleetSubscription;

    private MutableLiveData<NotificationDTO> notificationData = new MutableLiveData<>();

    private MutableLiveData<ChatMessageResponseDTO> incomingChatMessage = new MutableLiveData<>();
    private MutableLiveData<Boolean> connectionStatus = new MutableLiveData<>();

    private Gson gson;
    private boolean isConnected = false;

    private WebSocketManager() {
        compositeDisposable = new CompositeDisposable();
        locationDisposables = new CompositeDisposable();
        stomp = Stomp.over(Stomp.ConnectionProvider.OKHTTP, serverUrl);

        gson = new GsonBuilder()
                .registerTypeAdapter(LocalDateTime.class,
                        (JsonDeserializer<LocalDateTime>) (json, type, ctx) ->
                                LocalDateTime.parse(json.getAsString()))
                .create();
    }

    public static synchronized WebSocketManager getInstance() {
        if (instance == null) {
            instance = new WebSocketManager();
        }
        return instance;
    }

    public MutableLiveData<NotificationDTO> getData() {
        return notificationData;
    }

    public MutableLiveData<ChatMessageResponseDTO> getIncomingMessage() {
        return incomingChatMessage;
    }

    public MutableLiveData<Boolean> getConnectionStatus() {
        return connectionStatus;
    }

    public boolean isConnected() {
        return isConnected;
    }

    public void connect(String jwtToken) {
        if (isConnected) {
            connectionStatus.postValue(true);
            return;
        }

        List<StompHeader> headers = new ArrayList<>();
        if (jwtToken != null && !jwtToken.isEmpty()) {
            headers.add(new StompHeader("Authorization", "Bearer " + jwtToken));
        }

        connectInternal(headers);
    }

    /**
     * Anonymous STOMP connect for public fleet map (no JWT).
     */
    public void connectAnonymous() {
        if (isConnected) {
            connectionStatus.postValue(true);
            return;
        }
        connectInternal(new ArrayList<>());
    }

    private void connectInternal(List<StompHeader> headers) {
        stomp.connect(headers);

        Disposable lifecycle = stomp.lifecycle()
                .subscribeOn(Schedulers.io())
                .observeOn(AndroidSchedulers.mainThread())
                .subscribe(lifecycleEvent -> {
                    switch (lifecycleEvent.getType()) {
                        case OPENED:
                            isConnected = true;
                            connectionStatus.postValue(true);
                            break;
                        case ERROR:
                            isConnected = false;
                            connectionStatus.postValue(false);
                            break;
                        case CLOSED:
                            isConnected = false;
                            connectionStatus.postValue(false);
                            break;
                        case FAILED_SERVER_HEARTBEAT:
                            break;
                    }
                });

        compositeDisposable.add(lifecycle);
    }

    public void sendDriverLocation(DriverLocationUpdateMessage message) {
        if (!isConnected || message == null) {
            Log.w(TAG, "Cannot send driver location: not connected");
            return;
        }

        String jsonMessage = gson.toJson(message);

        stomp.send("/app/location/driver-update", jsonMessage)
                .subscribeOn(Schedulers.io())
                .observeOn(AndroidSchedulers.mainThread())
                .subscribe(() -> Log.d(TAG, "Driver location sent via WebSocket"),
                        throwable -> Log.e(TAG, "Error sending driver location", throwable));
    }

    public void subscribeToRideLocation(long rideId, Consumer<RideLocationUpdateMessage> callback) {
        unsubscribeRideLocation(rideId);

        String topicPath = "/topic/rides/" + rideId + "/location";
        Log.d(TAG, "Subscribing to ride location: " + topicPath);

        Disposable subscription = stomp.topic(topicPath)
                .subscribeOn(Schedulers.io())
                .observeOn(AndroidSchedulers.mainThread())
                .subscribe(topicMessage -> {
                    try {
                        RideLocationUpdateMessage update = gson.fromJson(
                                topicMessage.getPayload(),
                                RideLocationUpdateMessage.class
                        );
                        if (update != null && callback != null) {
                            callback.accept(update);
                        }
                    } catch (Exception e) {
                        Log.e(TAG, "Error parsing ride location update", e);
                    }
                }, throwable -> Log.e(TAG, "Error subscribing to ride location", throwable));

        rideLocationSubscriptions.put(rideId, subscription);
        locationDisposables.add(subscription);
    }

    public void unsubscribeRideLocation(long rideId) {
        Disposable subscription = rideLocationSubscriptions.remove(rideId);
        if (subscription != null && !subscription.isDisposed()) {
            subscription.dispose();
        }
    }

    public void subscribeToFleet(Consumer<VehicleLocation> callback) {
        unsubscribeFleet();

        String topicPath = "/topic/fleet/vehicles";
        Log.d(TAG, "Subscribing to fleet: " + topicPath);

        fleetSubscription = stomp.topic(topicPath)
                .subscribeOn(Schedulers.io())
                .observeOn(AndroidSchedulers.mainThread())
                .subscribe(topicMessage -> {
                    try {
                        VehicleLocation update = gson.fromJson(
                                topicMessage.getPayload(),
                                VehicleLocation.class
                        );
                        if (update != null && callback != null) {
                            callback.accept(update);
                        }
                    } catch (Exception e) {
                        Log.e(TAG, "Error parsing fleet location update", e);
                    }
                }, throwable -> Log.e(TAG, "Error subscribing to fleet", throwable));

        locationDisposables.add(fleetSubscription);
    }

    public void unsubscribeFleet() {
        if (fleetSubscription != null && !fleetSubscription.isDisposed()) {
            fleetSubscription.dispose();
        }
        fleetSubscription = null;
    }

    private void clearLocationSubscriptions() {
        for (Long rideId : new ArrayList<>(rideLocationSubscriptions.keySet())) {
            unsubscribeRideLocation(rideId);
        }
        unsubscribeFleet();
        if (locationDisposables != null) {
            locationDisposables.clear();
            locationDisposables = new CompositeDisposable();
        }
    }

    public void subscribeToNotifications() {
        String topicPath = "/user/queue/notifications";
        Log.d(TAG, "📡 Subscribing to: " + topicPath);

        Disposable topic = stomp.topic(topicPath)
                .subscribeOn(Schedulers.io())
                .observeOn(AndroidSchedulers.mainThread())
                .subscribe(topicMessage -> {
                    Log.d(TAG, "✅ NOTIFICATION RECEIVED via WebSocket");
                    Log.d(TAG, "📦 Payload: " + topicMessage.getPayload());
                    handleNotificationMessage(topicMessage.getPayload());
                }, throwable -> {
                    Log.e(TAG, "❌ Error subscribing to notifications", throwable);
                });

        compositeDisposable.add(topic);
    }

    public void subscribeToUserMessages() {
        String topicPath = "/user/queue/messages";

        Disposable topic = stomp.topic(topicPath)
                .subscribeOn(Schedulers.io())
                .observeOn(AndroidSchedulers.mainThread())
                .subscribe(topicMessage -> {
                    Log.d(TAG, "✅ Received chat message on user queue: " + topicMessage.getPayload());
                    handleChatMessage(topicMessage.getPayload());
                }, throwable -> {
                    Log.e(TAG, "❌ Error subscribing to user messages", throwable);
                });

        compositeDisposable.add(topic);
    }

    public void subscribeToAdminMessages() {
        String topicPath = "/topic/admin/messages";

        Disposable topic = stomp.topic(topicPath)
                .subscribeOn(Schedulers.io())
                .observeOn(AndroidSchedulers.mainThread())
                .subscribe(topicMessage -> {
                    Log.d(TAG, "✅ Received chat message on admin topic: " + topicMessage.getPayload());
                    handleChatMessage(topicMessage.getPayload());
                }, throwable -> {
                    Log.e(TAG, "❌ Error subscribing to admin messages", throwable);
                });

        compositeDisposable.add(topic);
    }

    public void subscribeToBothChatChannels() {
        subscribeToUserMessages();
        subscribeToAdminMessages();
    }
    public void sendChatMessage(SendMessageDTO messageDTO) {
        if (!isConnected) {
            return;
        }

        String jsonMessage = gson.toJson(messageDTO);

        stomp.send("/app/chat/send", jsonMessage)
                .subscribeOn(Schedulers.io())
                .observeOn(AndroidSchedulers.mainThread())
                .subscribe(() -> {
                    Log.d(TAG, "✅ Message sent successfully to backend");
                }, throwable -> {
                    Log.e(TAG, "❌ Error sending message: " + throwable.getMessage(), throwable);
                });
    }

    private void handleNotificationMessage(String payload) {
        try {
            NotificationDTO notification = gson.fromJson(payload, NotificationDTO.class);
            notificationData.postValue(notification);
        } catch (Exception e) {
            Log.e(TAG, "❌ Error parsing notification", e);
        }
    }

    private void handleChatMessage(String payload) {
        try {
            ChatMessageResponseDTO message = gson.fromJson(payload, ChatMessageResponseDTO.class);
            incomingChatMessage.postValue(message);
        } catch (Exception e) {
            Log.e(TAG, "Error parsing chat message", e);
        }
    }

    public void disconnect() {
        clearLocationSubscriptions();
        if (stomp != null && isConnected) {
            stomp.disconnect();
        }
        if (compositeDisposable != null) {
            compositeDisposable.dispose();
            compositeDisposable = new CompositeDisposable();
        }
        isConnected = false;
        connectionStatus.postValue(false);
    }
}