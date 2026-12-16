package com.futscore.app;

import android.net.Uri;
import android.os.Bundle;
import android.os.Message;
import android.webkit.PermissionRequest;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {
    private volatile String lastDetectedM3u8Url;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(CastPlugin.class);
        AdBlocker.init();
        super.onCreate(savedInstanceState);

        if (bridge != null && bridge.getWebView() != null) {
            WebView webView = bridge.getWebView();

            // Intercepta window.open() y enlaces target="_blank" para descartarlos
            webView.getSettings().setSupportMultipleWindows(true);
            webView.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);

            webView.setWebChromeClient(new BridgeWebChromeClient(bridge) {
                @Override
                public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                    // Descarta cualquier pop-up o pestaña nueva lanzada por el reproductor
                    return false;
                }

                @Override
                public void onPermissionRequest(PermissionRequest request) {
                    // El DRM no necesita conceder permisos de cámara o micrófono al iframe.
                    if (request != null) {
                        request.deny();
                    }
                }
            });

            webView.setWebViewClient(new BridgeWebViewClient(bridge) {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    if (request != null && request.getUrl() != null) {
                        String url = request.getUrl().toString();

                        // Bloquear publicidad y scripts de pop-under antes de que carguen
                        if (AdBlocker.isAdUrl(url)) {
                            return AdBlocker.emptyResponse();
                        }

                        // Guardar el ultimo flujo de video detectado (para DLNA)
                        if (url.contains(".m3u8")) {
                            lastDetectedM3u8Url = url;
                        }
                    }
                    return super.shouldInterceptRequest(view, request);
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    Uri targetUrl = request.getUrl();

                    // Bloquear siempre redirecciones a dominios de anuncios/pop-ups
                    if (targetUrl != null && AdBlocker.isAdUrl(targetUrl.toString())) {
                        return true;
                    }

                    // Bloquear navegaciones iniciadas por el usuario dentro de iframes.
                    if (!request.isForMainFrame()) {
                        return request.hasGesture();
                    }

                    // Permitir navegación propia de la aplicación
                    String appHost = view.getUrl() != null ? Uri.parse(view.getUrl()).getHost() : null;
                    String targetHost = targetUrl != null ? targetUrl.getHost() : null;
                    String scheme = targetUrl != null ? targetUrl.getScheme() : null;

                    if ("capacitor".equals(scheme)
                            || (targetHost != null && targetHost.equals(appHost))
                            || "localhost".equals(targetHost)
                            || "127.0.0.1".equals(targetHost)) {
                        return super.shouldOverrideUrlLoading(view, request);
                    }

                    // Bloquear cualquier redirección externa hacia el navegador del móvil
                    return true;
                }
            });
        }

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (bridge != null && bridge.getWebView() != null && bridge.getWebView().canGoBack()) {
                    bridge.getWebView().goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                }
            }
        });
    }

    @Override
    public void onBackPressed() {
        if (bridge != null && bridge.getWebView() != null && bridge.getWebView().canGoBack()) {
            bridge.getWebView().goBack();
        } else {
            super.onBackPressed();
        }
    }
}