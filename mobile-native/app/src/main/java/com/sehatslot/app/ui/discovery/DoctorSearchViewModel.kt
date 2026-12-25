package com.sehatslot.app.ui.discovery

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.discovery.DiscoveryRepository
import com.sehatslot.app.data.discovery.DoctorSummaryDto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class DoctorSearchUiState(
    val loading: Boolean = true,
    val query: String = "",
    val specialization: String? = null,
    val specializations: List<String> = emptyList(),
    val doctors: List<DoctorSummaryDto> = emptyList(),
    val error: String? = null,
)

class DoctorSearchViewModel(private val repository: DiscoveryRepository) : ViewModel() {
    private val _state = MutableStateFlow(DoctorSearchUiState())
    val state: StateFlow<DoctorSearchUiState> = _state.asStateFlow()

    fun start() {
        viewModelScope.launch {
            repository.getSpecializations().onSuccess { list -> _state.update { it.copy(specializations = list) } }
        }
        search()
    }

    fun onQueryChange(q: String) {
        _state.update { it.copy(query = q) }
        search()
    }

    fun onSpecializationChange(spec: String?) {
        _state.update { it.copy(specialization = spec) }
        search()
    }

    fun search() {
        val q = _state.value.query
        val spec = _state.value.specialization
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            repository.searchDoctors(q, spec, sort = "earliest").fold(
                onSuccess = { list -> _state.update { it.copy(loading = false, doctors = list) } },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }
}

class DoctorSearchViewModelFactory(private val repository: DiscoveryRepository) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T = DoctorSearchViewModel(repository) as T
}
