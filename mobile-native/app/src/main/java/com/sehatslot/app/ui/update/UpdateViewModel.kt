package com.sehatslot.app.ui.update

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.update.UpdateManifest
import com.sehatslot.app.data.update.UpdateRepository
import com.sehatslot.app.data.update.UpdateState
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import java.io.File

class UpdateViewModel(private val repo: UpdateRepository) : ViewModel() {
    val state: StateFlow<UpdateState> = repo.state

    /** Used both for the silent launch-time check and the manual "Check for Updates" button (requirements #1 and #2). */
    fun checkForUpdate() = viewModelScope.launch { repo.checkForUpdate() }

    fun updateNow(manifest: UpdateManifest, mandatory: Boolean) = viewModelScope.launch { repo.downloadAndVerify(manifest, mandatory) }

    fun retryInstall(file: File, mandatory: Boolean) = repo.retryInstall(file, mandatory)

    fun dismiss() = repo.dismiss()
}

class UpdateViewModelFactory(private val repo: UpdateRepository) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
        require(modelClass.isAssignableFrom(UpdateViewModel::class.java))
        return UpdateViewModel(repo) as T
    }
}
