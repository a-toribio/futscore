package com.futscore.app;

import android.net.Uri;
import android.os.Bundle;
import android.os.Message;
import android.webkit.PermissionRequest;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppUpdaterPlugin.class);
        super.onCreate(savedInstanceState);

        if (bridge != null && bridge.getWebView() != null) {
            WebView webView = bridge.getWebView();

            // Intercepta window.open() y enlaces target="_blank" para descartarlos
            webView.getSettings().setSupportMultipleWindows(true);

            webView.setWebChromeClient(new BridgeWebChromeClient(bridge) {
                @Override
                public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                    // Descarta cualquier pop-up o pestaña nueva lanzada por el reproductor
                    return false;
                }

                @Override
                public void onPermissionRequest(PermissionRequest request) {
                    // Mantiene activo el DRM para canales protegidos (ESPN, Disney+, etc.)
                    if (request != null) {
                        request.grant(request.getResources());
                    }
                }
            });

            webView.setWebViewClient(new BridgeWebViewClient(bridge) {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    Uri targetUrl = request.getUrl();

                    // Permitir cargas internas dentro del iframe del reproductor
                    if (!request.isForMainFrame()) {
                        return false;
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