package com.sehatslot.app.ui.theme

import android.graphics.ImageDecoder
import android.graphics.drawable.AnimatedImageDrawable
import android.os.Build
import android.widget.ImageView
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import com.sehatslot.app.R

@Composable
internal fun PulseLogo(modifier: Modifier) {
    AndroidView(modifier = modifier, factory = { context ->
        ImageView(context).apply {
            setImageResource(R.drawable.brand)
            if (Build.VERSION.SDK_INT >= 28 && android.animation.ValueAnimator.areAnimatorsEnabled()) {
                val pulse = runCatching {
                    ImageDecoder.decodeDrawable(ImageDecoder.createSource(resources, R.raw.pulse_logo)) {
                        decoder, _, _ -> decoder.setTargetSize(192, 192)
                    } as? AnimatedImageDrawable
                }.getOrNull()
                if (pulse != null) {
                    setImageDrawable(pulse)
                    pulse.start()
                }
            }
        }
    }, onRelease = { view ->
        (view.drawable as? android.graphics.drawable.Animatable)?.stop()
    })
}
