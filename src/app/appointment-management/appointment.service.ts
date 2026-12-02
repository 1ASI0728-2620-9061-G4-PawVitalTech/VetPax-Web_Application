import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  AppointmentAgenda,
  AppointmentDetail,
  AvailabilityResponse,
  ScheduleAppointmentPayload,
  ClinicDirectoryPage,
  RescheduleAppointment,
} from './appointment.models';

@Injectable({ providedIn: 'root' })
export class AppointmentService {
  private readonly http = inject(HttpClient);
  private readonly appointmentsUrl = `${environment.apiBaseUrl}/appointments`;

  clinics(): Observable<ClinicDirectoryPage> {
    const params = new HttpParams().set('page', 1).set('pageSize', 50);
    return this.http.get<ClinicDirectoryPage>(`${environment.apiBaseUrl}/clinics`, { params });
  }

  agenda(clinicId: string, from: string, to: string, veterinarianId?: string): Observable<AppointmentAgenda> {
    let params = new HttpParams().set('clinicId', clinicId).set('from', from).set('to', to);
    if (veterinarianId) params = params.set('veterinarianId', veterinarianId);
    return this.http.get<AppointmentAgenda>(`${this.appointmentsUrl}/agenda`, { params });
  }

  availability(clinicId: string, veterinarianId: string, date: string, petId?: string): Observable<AvailabilityResponse> {
    let params = new HttpParams().set('clinicId', clinicId).set('veterinarianId', veterinarianId).set('date', date);
    if (petId) params = params.set('petId', petId);
    return this.http.get<AvailabilityResponse>(`${this.appointmentsUrl}/availability`, { params });
  }

  schedule(payload: ScheduleAppointmentPayload): Observable<unknown> {
    return this.http.post<unknown>(this.appointmentsUrl, payload);
  }

  detail(appointmentId: string): Observable<AppointmentDetail> {
    return this.http.get<AppointmentDetail>(`${this.appointmentsUrl}/${appointmentId}`);
  }

  cancel(appointmentId: string): Observable<AppointmentDetail> {
    return this.http.patch<AppointmentDetail>(`${this.appointmentsUrl}/${appointmentId}`, {
      operation: 'cancel',
    });
  }

  reschedule(appointmentId: string, payload: RescheduleAppointment): Observable<AppointmentDetail> {
    return this.http.patch<AppointmentDetail>(`${this.appointmentsUrl}/${appointmentId}`, payload);
  }
}
