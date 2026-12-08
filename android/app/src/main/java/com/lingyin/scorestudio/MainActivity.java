package com.lingyin.scorestudio;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LingyinNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
