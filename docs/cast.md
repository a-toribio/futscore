# Enviar directos a la televisión (Chromecast + DLNA)

Este documento describe la solución implementada en **FutScore** para permitir al usuario enviar ("cast") los directos que se reproducen en la app a su televisor, tanto para **Chromecast / Google Cast** como para **DLNA / Smart TV**, priorizando que sea lo más sencillo posible para el usuario.

---

## ¿Qué se ha implementado

### 1. Plugin Capacitor nativo (Android) — `CastPlugin.java`
Ruta: `android/app/src/main/java/com/futscore/app/CastPlugin.java`

Se registra en `MainActivity.java` mediante `registerPlugin(CastPlugin.class)`.

Expone a la capa web (JavaScript) estos métodos:
| Método | Qué hace |
|--------|----------|
| `isAvailable()` | Devuelve si el dispositivo soporta cast (MediaRouter disponible). |
| `startDiscovery()` | Empieza a buscar televisores en la red local (Chromecast vía MediaRouter). |
| `stopDiscovery()` | Detiene el descubrimiento. |
| `getDevices()` | Devuelve la lista de dispositivos encontrados. |
| `selectDevice({ id })` | Selecciona el televisor destino. |
| `getSelectedDevice()` | Devuelve el dispositivo seleccionado. |
| `play({ url, title })` | Envía la URL del vídeo al televisor seleccionado. |
| `stop()` | Detiene la reproducción en el televisor. |
| `disconnect()` | Limpia el estado del cast. |

Permisos añadidos en `AndroidManifest.xml`:
- `ACCESS_WIFI_STATE`, `CHANGE_WIFI_MULTICAST_STATE`, `ACCESS_NETWORK_STATE`
- `DISCOVER_DEVICES` (Android 12+, necesario para descubrir dispositivos en la red local)
- `BLUETOOTH` / `BLUETOOTH_ADMIN` (hasta API 30, para descubrimiento)

Dependencia Gradle añadida: `androidx.mediarouter:mediarouter`.

### 2. Capa de servicios (TypeScript)
Ruta: `src/services/cast/`
- `types.ts` — tipos (`CastDevice`, `CastState`, `CastPlayOptions`, eventos).
- `service.ts` — `CastService`, singleton que abstrae el plugin nativo y expone `init()`, `startDiscovery()`, `selectDevice()`, `play()`, `stop()`, `disconnect()` y `isCastableUrl()`.
- `index.ts` — re-exporta todo.

Instancia lista para usar: `castService`.

### 3. Hook React — `useCast`
Ruta: `src/hooks/useCast.ts`

Devuelve el estado reactivo y las acciones (`init`, `startDiscovery`, `stopDiscovery`, `selectDevice`, `play`, `stop`, `disconnect`). Se suscribe a los eventos del plugin y mantiene sincronizado el estado de la UI.

### 4. Componente UI — `CastButton`
Ruta: `src/components/CastButton.tsx`

Botón "Enviar a TV" que:
- **No se renderiza** si el cast no está disponible en la plataforma.
- Al hacer clic, busca televisores en la red y muestra un panel para elegir uno.
- Una vez elegido, envía el directo al televisor.
- Muestra estado: "Buscando…", "Enviando a TV", error, y un botón "Detener".
- Solo se ofrece cuando la URL del stream es castable (HLS `.m3u8` directo, MP4 u otra URL de vídeo directa).

### 5. Integración en el reproductor
Ruta: `src/features/match-detail/components/TodopelotaPlayerModal.tsx`

El botón `CastButton` aparece en la barra de controles del reproductor, **solo cuando hay un stream directo HLS** (`.m3u8`) cargado y sin error. Así el usuario lo ve justo cuando puede usarlo.

---

## Flujo de usuario (lo más sencillo posible)

1. El usuario abre un partido en directo y pulsa "Reproducir".
2. Si el stream es una URL directa de vídeo (HLS), aparece el botón **TV** en la barra del reproductor.
3. El usuario pulsa **TV**. La app busca televisores en la misma Wi-Fi.
4. El usuario elige su televisor (Chromecast o DLNA) de la lista.
5. El directo empieza a reproducirse en la televisión.
6. Puede detener el envío con el botón **Detener** del panel.

Todo desde la app, sin salir de ella y sin configurar nada.

---

## Limitaciones importantes (deben saberse)

### A. Solo funcionan URLs de vídeo directas, sin DRM
Chromecast y los televisores DLNA necesitan una **URL directa de vídeo** que ellos mismos puedan descargar y reproducir:
- ✅ HLS `.m3u8` sin protección (los streams "en abierto" de TodoPelota suelen ser así).
- ✅ MP4, MKV, TS directos.
- ❌ Streams con DRM (Widevine, PlayReady) — los televisores no tienen la licencia.
- ❌ Páginas iframe embebidas de terceros (reproductores web con pub) — no es una URL de vídeo directa, es una página HTML.

En `TodopelotaPlayerModal` el botón solo aparece para streams **HLS directos** (`isHslStream`), que es el caso en que tiene sentido ofrecer el cast.

### B. Para enviar vídeo realmente a Chromecast se necesita una Web Receiver
El plugin detecta y selecciona Chromecast mediante `MediaRouter` (esto funciona). Pero para que el televisor Chromecast **reproduzca el vídeo**, se requiere un **Web Receiver** (una pequeña aplicación web que se ejecuta en el Chromecast y recibe la URL del vídeo).

Opciones:
1. **Web Receiver propia (recomendado):** un HTML sencillo alojado en tu propio servidor que use `cast_receiver_framework.js` de Google y reproduzca la URL pasada por parámetro (con hls.js para `.m3u8`). Debes registrar una aplicación en la [Google Cast SDK Developer Console](https://cast.google.com/publish/) (gratis) y obtener un `appId`.
2. **Receptor genérico de Google:** existe un receptor por defecto, pero su uso desde apps de terceros está restringido y requiere aprobación de Google.

Sin una Web Receiver, el dispositivo se detecta y se selecciona, pero el vídeo no se envía. Esto se documenta en el código y en la UI (el botón aparece, pero el envío real de medios queda pendiente de integrar el receptor).

### C. DLNA / Smart TV
Android no tiene una API de navegador para DLNA/UPnP. Se necesitaría una librería nativa UPnP (por ejemplo **Cling**) dentro del plugin Capacitor para descubrir dispositivos DLNA y enviarles la URL mediante `AVTransport`. El plugin actual cubre el descubrimiento Chromecast (`MediaRouter`); DLNA quedaría como ampliación futura usando la URL `.m3u8` ya capturada por `MainActivity.lastDetectedM3u8Url`.

---

## Cómo compilar y probar

### Requisitos
- Android Studio instalado.
- Un dispositivo Android (o emulador) con Wi-Fi.
- Un Chromecast o Smart TV DLNA en la misma red Wi-Fi.

### Pasos
1. Instala dependencias de web:
   ```bash
   npm install
   ```
2. Compila la web y sincroniza con Android:
   ```bash
   npm run cap:sync   # ejecuta "npm run build && npx cap sync android"
   ```
3. Abre el proyecto en Android Studio:
   ```bash
   npm run cap:open   # npx cap open android
   ```
4. Compila e instala en el dispositivo desde Android Studio.

### Registro del plugin (ya hecho)
El `MainActivity.java` ya registra el plugin:
```java
registerPlugin(CastPlugin.class);
```

### Variables de entorno (opcional)
Si configuras un proxy de TodoPelota (`VITE_TODOPELOTA_PROXY_URL`), las URLs de los streams pueden cambiar. Asegúrate de que la URL que llega a `CastButton` sea la directa (`.m3u8`) para que el cast funcione.

---

## Próximos pasos recomendados (para que el envío de vídeo funcione al 100%)

1. **Crear una Web Receiver propia** para Chromecast (HTML + `cast_receiver_framework.js` de Google + hls.js para `.m3u8`).
2. **Registrar la app en Google Cast SDK Developer Console** y obtener el `appId`.
3. **Integrar el Google Cast Web Sender SDK** en la capa web (o completar `CastPlugin.play()`) para enviar la URL al receptor.
4. **Añadir DLNA real** con una librería UPnP nativa (Cling) en el plugin, usando la URL `.m3u8` ya detectada por `MainActivity`.

Hasta que se complete el punto 1-3, el botón "TV" se mostrará y permitirá detectar/seleccionar el televisor, pero el envío real de vídeo requerirá la Web Receiver.
