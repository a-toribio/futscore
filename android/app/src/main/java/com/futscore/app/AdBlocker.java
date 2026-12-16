package com.futscore.app;

import android.net.Uri;
import android.webkit.WebResourceResponse;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;

/**
 * Bloquea anuncios y pop-ups a nivel de red en el WebView de la app.
 *
 * Se consulta en {@link MainActivity#shouldOverrideUrlLoading} y en
 * {@link MainActivity#shouldInterceptRequest} para descartar peticiones a redes
 * de anuncios antes de que se carguen.
 *
 * Reglas de seguridad:
 *  - Los dominios conocidos de anuncios (AD_DOMAINS + lista remota) se bloquean siempre,
 *    incluso si sirven vídeo (p. ej. anuncios VAST .mp4).
 *  - Los segmentos y manifiestos de vídeo legítimos (.m3u8, .ts, .mp4, .mpd) y licencias DRM
 *    no se someten al filtro por substring para evitar falsos positivos en CDNs de vídeo.
 */
public class AdBlocker {
    /** Dominios completos de redes de anuncios / pop-unders (match exacto de host o padre). */
    private static final Set<String> AD_DOMAINS = ConcurrentHashMap.newKeySet();

    static {
        AD_DOMAINS.addAll(Arrays.asList(
            // Redes de anuncios y pop-unders frecuentes en streams
            "doubleclick.net",
            "googlesyndication.com",
            "googleadservices.com",
            "adservice.google.com",
            "popads.net",
            "popcash.net",
            "propellerads.com",
            "onclickalgo.com",
            "onclkds.com",
            "adsterra.com",
            "highperformanceformat.com",
            "topcreativeformat.com",
            "exoclick.com",
            "exosrv.com",
            "tsyndicate.com",
            "realsrv.com",
            "magsrv.com",
            "trafficjunky.com",
            "juicyads.com",
            "hilltopads.net",
            "monetag.com",
            "acscdn.com",
            "histats.com",
            "mc.yandex.ru",
            "adskeeper.com",
            "mgid.com",
            "taboola.com",
            "outbrain.com",
            "criteo.com",
            "rubiconproject.com",
            "pubmatic.com",
            "openx.net",
            "adnxs.com",
            "smartadserver.com",
            "richpush.co",
            "pushnami.com",
            "betteradsystem.com",
            "bebi.com",
            "adsco.re",
            "a-ads.com",
            "clickadu.com",
            "bidvertiser.com",
            "ero-advertising.com",
            "plugrush.com",
            "trafficfactory.biz",
            "trafficstars.com",
            "admaven.com",
            "ad-maven.com",
            "galaksion.com",
            "evadav.com",
            "dtscout.com",
            "bongacams.com",
            "livejasmin.com",
            "chaturbate.com",
            "stripchat.com",
            // Shorteners y redes de anuncios frecuentes en streaming de fútbol
            "adf.ly",
            "shorte.st",
            "ouo.io",
            "shrtco.de",
            "content.ad",
            "media.net",
            "advertising.com",
            "amung.us"
        ));
    }

    /**
     * Substrings de anuncios (match si el host las contiene).
     * Solo tokens muy específicos de redes de anuncios / pop-unders / cams
     * para evitar falsos positivos en CDNs de vídeo.
     */
    private static final List<String> AD_SUBSTRINGS = Arrays.asList(
        "popads", "popcash", "popunder", "popin",
        "adsterra", "adf.ly", "adfly", "adstream", "advertica", "adxcore",
        "admaven", "ad-maven", "adxpansion", "adsystem", "adskeeper",
        "propeller", "exoclick", "exosrv", "tsyndicate", "realsrv", "magsrv",
        "trafficjunky", "trafficfactory", "trafficstars", "juicyads",
        "hilltopads", "monetag", "mgid", "taboola", "outbrain", "criteo",
        "rubiconproject", "pubmatic", "adnxs", "smartadserver", "richpush",
        "richads", "pushnami", "plugrush", "clickadu", "bidvertiser",
        "ero-advertising", "a-ads", "adsco.re", "mellowads", "doublepulse",
        "impactradius", "pubmine", "servedby", "waplog", "galaksion",
        "evadav", "dtscout", "onclkds", "onclickalgo",
        "bongacams", "livejasmin", "chaturbate", "stripchat",
        "myfreecams", "camsoda", "jerkmate"
    );

    private static volatile boolean remoteListLoaded = false;

    public static void init() {
        if (remoteListLoaded) return;
        remoteListLoaded = true;

        Executors.newSingleThreadExecutor().execute(() -> {
            try {
                URL url = new URL("https://pgl.yoyo.org/adservers/serverlist.php?hostformat=nohtml&showintro=0&mimetype=plaintext");
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(4000);
                conn.setReadTimeout(4000);

                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        String domain = line.trim().toLowerCase();
                        if (!domain.isEmpty() && !domain.startsWith("#")) {
                            AD_DOMAINS.add(domain);
                        }
                    }
                }
            } catch (Exception ignored) {
                // Si falla la descarga, sigue funcionando con la lista integrada
            }
        });
    }

    public static boolean isAdUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isEmpty()) return false;

        try {
            String lower = rawUrl.toLowerCase();
            Uri uri = Uri.parse(lower);
            String host = uri.getHost();
            if (host == null || host.isEmpty()) return false;

            // 1. Match exacto de host contra dominios de anuncios conocidos
            if (AD_DOMAINS.contains(host)) return true;

            // 2. Match de dominios padre (cdn.popads.net -> popads.net)
            int dotIndex = host.indexOf('.');
            while (dotIndex != -1) {
                String parentDomain = host.substring(dotIndex + 1);
                if (AD_DOMAINS.contains(parentDomain)) {
                    return true;
                }
                dotIndex = host.indexOf('.', dotIndex + 1);
            }

            // 3. No aplicar heurística de substrings a segmentos de vídeo o licencias DRM
            String path = uri.getPath();
            if (path != null && (path.endsWith(".m3u8")
                    || path.endsWith(".ts")
                    || path.endsWith(".mp4")
                    || path.endsWith(".mpd"))) {
                return false;
            }
            if (lower.contains("widevine") || lower.contains("license")) {
                return false;
            }

            // 4. Match de substring de anuncios (host contiene el token)
            for (String token : AD_SUBSTRINGS) {
                if (host.contains(token)) return true;
            }
        } catch (Exception ignored) {
        }

        return false;
    }

    public static WebResourceResponse emptyResponse() {
        return new WebResourceResponse(
            "text/plain",
            "utf-8",
            new ByteArrayInputStream(new byte[0])
        );
    }
}
