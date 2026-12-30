<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Email undangan aktivasi akun karyawan baru (PRD 6.1).
 */
class EmployeeInvitationNotification extends Notification
{
    use Queueable;

    public function __construct(
        private readonly string $token,
        private readonly string $email,
    ) {}

    /**
     * @return array<int, string>
     */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $url = rtrim((string) config('app.frontend_url'), '/')
            .'/activate?'.http_build_query([
                'token' => $this->token,
                'email' => $this->email,
            ]);

        $days = (int) config('attendance.invitation_expiry_days', 7);

        return (new MailMessage)
            ->subject('Undangan Aktivasi Akun — '.config('app.name'))
            ->greeting('Halo '.$notifiable->name.',')
            ->line('Anda diundang untuk bergabung dengan aplikasi absensi '.config('app.name').'.')
            ->line('Klik tombol di bawah untuk mengatur kata sandi dan mengaktifkan akun Anda.')
            ->action('Aktifkan Akun', $url)
            ->line("Tautan undangan ini berlaku {$days} hari dan hanya dapat dipakai satu kali.")
            ->line('Jika tautan sudah kedaluwarsa, minta admin mengirim ulang undangan.');
    }
}
