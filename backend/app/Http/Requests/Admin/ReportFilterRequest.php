<?php

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Filter rekap dan ekspor absensi (PRD 4.2.6, 4.2.7).
 * Default tanpa parameter: dari awal bulan berjalan sampai hari ini.
 */
class ReportFilterRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $this->merge([
            'from' => $this->filled('from') ? $this->input('from') : now()->startOfMonth()->toDateString(),
            'to' => $this->filled('to') ? $this->input('to') : now()->toDateString(),
        ]);
    }

    public function rules(): array
    {
        return [
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
            'employee_id' => ['nullable', 'string', 'max:50'],
            'status' => ['nullable', 'in:normal,late,absent,leave'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ];
    }

    public function messages(): array
    {
        return [
            'from.required' => 'Tanggal awal wajib diisi.',
            'from.date_format' => 'Tanggal awal harus berformat YYYY-MM-DD.',
            'to.required' => 'Tanggal akhir wajib diisi.',
            'to.date_format' => 'Tanggal akhir harus berformat YYYY-MM-DD.',
            'to.after_or_equal' => 'Tanggal akhir tidak boleh sebelum tanggal awal.',
            'status.in' => 'Status harus salah satu dari normal, late, absent, leave.',
            'per_page.integer' => 'Jumlah data per halaman harus berupa angka.',
            'per_page.min' => 'Jumlah data per halaman minimal 1.',
            'per_page.max' => 'Jumlah data per halaman maksimal 100.',
        ];
    }
}
