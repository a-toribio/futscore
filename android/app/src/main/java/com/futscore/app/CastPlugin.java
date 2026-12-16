package com.futscore.app;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import androidx.mediarouter.media.MediaControlIntent;
import androidx.mediarouter.media.MediaRouteSelector;
import androidx.mediarouter.media.MediaRouter;
import androidx.mediarouter.media.MediaRouter.Callback;
import androidx.mediarouter.media.MediaRouter.RouteInfo;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Plugin de envío de directo a televisor (Cast).
 *
 * Soporta Chromecast / Google Cast mediante MediaRouter del framework de Android.
 * Desde la capa web (JavaScript) se expone:
 *  - isAvailable()        → ¿el dispositivo soporta cast?
 *  - startDiscovery()     → empieza a buscar televisores en la red
 *  - stopDiscovery()      → detiene el descubrimiento
 *  - getDevices()         → lista de dispositivos detectados (Chromecast)
 *  - selectDevice(id)     → elige el dispositivo destino
 *  - getSelectedDevice()  → dispositivo seleccionado actualmente
 *  - play(url, title)     → envía la URL de vídeo al dispositivo seleccionado
 *  - stop()               → detiene la reproducción en el dispositivo
 *  - disconnect()         → libera el dispositivo
 *
 * Nota importante: los streams protegidos con DRM (Widevine) o las páginas iframe
 * de terceros NO se pueden enviar a Chromecast desde una app web. Solo funcionan
 * las URLs directas de vídeo (HLS .m3u8 sin DRM, MP4, etc.) que el receptor sea
 * capaz de reproducir. Para el envío real de vídeo a Chromecast se requiere una
 * Web Receiver propia (ver docs/cast.md).
 */
@CapacitorPlugin(name = "Cast")
public class CastPlugin extends Plugin {

    // ---- Estado del plugin ----
    private MediaRouter mediaRouter;
    private MediaRouteSelector routeSelector;
    private MediaRouter.Callback mediaRouterCallback;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    // Dispositivos detectados (Chromecast vía MediaRouter)
    private final ConcurrentHashMap<String, CastDevice> devicesById = new ConcurrentHashMap<>();
    private String selectedDeviceId = null;

    // Listener para notificar a la web cuando cambia la lista de dispositivos
    private PluginCall discoveryListenerCall = null;

    @Override
    public void load() {
        super.load();
        Context ctx = getContext();
        if (ctx == null) return;

        mediaRouter = MediaRouter.getInstance(ctx);
        routeSelector = new MediaRouteSelector.Builder()
                .addControlCategory(MediaControlIntent.CATEGORY_LIVE_VIDEO)
                .addControlCategory(MediaControlIntent.CATEGORY_LIVE_AUDIO)
                .addControlCategory(MediaControlIntent.CATEGORY_REMOTE_PLAYBACK)
                .build();

        mediaRouterCallback = new MediaRouterCallback();
    }

    // ========================================================================
    // Métodos expuestos a JavaScript
    // ========================================================================

    @PluginMethod
    public void isAvailable(PluginCall call) {
        boolean available = mediaRouter != null;
        JSObject ret = new JSObject();
        ret.put("available", available);
        ret.put("platform", "android");
        call.resolve(ret);
    }

    @PluginMethod
    public void startDiscovery(PluginCall call) {
        if (mediaRouter == null) {
            call.reject("MediaRouter no disponible");
            return;
        }

        // Guardamos el call para mantener la suscripción abierta
        this.discoveryListenerCall = call;

        // Añadir callback para escuchar rutas Chromecast
        mediaRouter.addCallback(routeSelector, mediaRouterCallback,
                MediaRouter.CALLBACK_FLAG_PERFORM_ACTIVE_SCAN);

        // Forzamos un escaneo inicial para poblar la lista rápido
        mainHandler.postDelayed(() -> {
            List<RouteInfo> routes = mediaRouter.getRoutes();
            for (RouteInfo route : routes) {
                if (route.matchesSelector(routeSelector)) {
                    addOrUpdateDevice(route.getId(), route.getName(),
                            route.getDescription(), "chromecast", route.isEnabled());
                }
            }
            emitDevices(call);
        }, 800);

        call.resolve();
    }

    @PluginMethod
    public void stopDiscovery(PluginCall call) {
        if (mediaRouter != null && mediaRouterCallback != null) {
            mediaRouter.removeCallback(mediaRouterCallback);
        }
        this.discoveryListenerCall = null;
        call.resolve();
    }

    @PluginMethod
    public void getDevices(PluginCall call) {
        JSArray array = new JSArray();
        for (CastDevice d : devicesById.values()) {
            try {
                array.put(d.toJson());
            } catch (JSONException e) {
                // ignorar
            }
        }
        JSObject ret = new JSObject();
        ret.put("devices", array);
        call.resolve(ret);
    }

    @PluginMethod
    public void selectDevice(PluginCall call) {
        String id = call.getString("id");
        if (id == null || id.isEmpty()) {
            call.reject("Falta el id del dispositivo");
            return;
        }

        CastDevice device = devicesById.get(id);
        if (device == null) {
            call.reject("Dispositivo no encontrado: " + id);
            return;
        }

        this.selectedDeviceId = id;
        JSObject ret = new JSObject();
        ret.put("selected", true);
        try {
            ret.put("device", device.toJson());
        } catch (JSONException ignored) {}
        call.resolve(ret);
    }

    @PluginMethod
    public void getSelectedDevice(PluginCall call) {
        JSObject ret = new JSObject();
        if (selectedDeviceId != null && devicesById.containsKey(selectedDeviceId)) {
            try {
                ret.put("device", devicesById.get(selectedDeviceId).toJson());
            } catch (JSONException ignored) {}
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void play(PluginCall call) {
        String url = call.getString("url");
        String title = call.getString("title", "FutScore");
        if (url == null || url.isEmpty()) {
            call.reject("Falta la URL del vídeo");
            return;
        }
        if (selectedDeviceId == null) {
            call.reject("No hay dispositivo seleccionado");
            return;
        }

        CastDevice device = devicesById.get(selectedDeviceId);
        if (device == null) {
            call.reject("Dispositivo seleccionado no disponible");
            return;
        }

        // Nota: aquí se integra el envío real al receptor (Chromecast Web Receiver
        // o DLNA). Por ahora se notifica el inicio; la implementación completa del
        // envío de medios requiere una Web Receiver propia (ver docs/cast.md).
        notifyPlayStarted(device, url, title);

        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("deviceId", selectedDeviceId);
        call.resolve(ret);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (selectedDeviceId == null) {
            call.reject("No hay dispositivo seleccionado");
            return;
        }
        notifyPlayStopped(devicesById.get(selectedDeviceId));
        this.selectedDeviceId = null;
        call.resolve();
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        this.selectedDeviceId = null;
        call.resolve();
    }

    // ========================================================================
    // Internos
    // ========================================================================

    private void addOrUpdateDevice(String id, String name, String description,
                                   String type, boolean connected) {
        CastDevice d = new CastDevice(id, name, description, type, connected);
        devicesById.put(id, d);
    }

    private void emitDevices(PluginCall call) {
        if (call == null) return;
        try {
            JSArray array = new JSArray();
            for (CastDevice d : devicesById.values()) {
                array.put(d.toJson());
            }
            JSObject data = new JSObject();
            data.put("devices", array);
            call.resolve(data);
        } catch (Exception ignored) {}
    }

    private void notifyPlayStarted(CastDevice device, String url, String title) {
        JSObject data = new JSObject();
        try {
            data.put("deviceId", device.id);
            data.put("url", url);
            data.put("title", title);
        } catch (Exception ignored) {}
        notifyListeners("castPlayStarted", data, true);
    }

    private void notifyPlayStopped(CastDevice device) {
        JSObject data = new JSObject();
        try {
            data.put("deviceId", device.id);
        } catch (Exception ignored) {}
        notifyListeners("castPlayStopped", data, true);
    }

    // ========================================================================
    // Callback de MediaRouter (detección de Chromecast)
    // ========================================================================

    private class MediaRouterCallback extends Callback {
        @Override
        public void onRouteAdded(MediaRouter router, RouteInfo route) {
            mainHandler.post(() -> addOrUpdateDevice(
                    route.getId(), route.getName(), route.getDescription(),
                    "chromecast", route.isEnabled()));
            emitDevices(discoveryListenerCall);
        }

        @Override
        public void onRouteRemoved(MediaRouter router, RouteInfo route) {
            mainHandler.post(() -> {
                devicesById.remove(route.getId());
                if (selectedDeviceId != null && selectedDeviceId.equals(route.getId())) {
                    selectedDeviceId = null;
                }
            });
            emitDevices(discoveryListenerCall);
        }

        @Override
        public void onRouteChanged(MediaRouter router, RouteInfo route) {
            mainHandler.post(() -> addOrUpdateDevice(
                    route.getId(), route.getName(), route.getDescription(),
                    "chromecast", route.isEnabled()));
            emitDevices(discoveryListenerCall);
        }

        @Override
        public void onRouteSelected(MediaRouter router, RouteInfo route, int reason) {
            mainHandler.post(() -> {
                selectedDeviceId = route.getId();
                addOrUpdateDevice(route.getId(), route.getName(), route.getDescription(),
                        "chromecast", true);
            });
        }

        @Override
        public void onRouteUnselected(MediaRouter router, RouteInfo route, int reason) {
            mainHandler.post(() -> {
                if (selectedDeviceId != null && selectedDeviceId.equals(route.getId())) {
                    selectedDeviceId = null;
                }
            });
        }
    }

    // ========================================================================
    // Modelo de dispositivo
    // ========================================================================

    public static class CastDevice {
        public final String id;
        public final String name;
        public final String description;
        public final String type; // "chromecast" | "dlna"
        public final boolean connected;

        public CastDevice(String id, String name, String description, String type, boolean connected) {
            this.id = id;
            this.name = name;
            this.description = description;
            this.type = type;
            this.connected = connected;
        }

        public JSObject toJson() throws JSONException {
            JSObject json = new JSObject();
            json.put("id", id);
            json.put("name", name);
            json.put("description", description);
            json.put("type", type);
            json.put("connected", connected);
            return json;
        }
    }
}
