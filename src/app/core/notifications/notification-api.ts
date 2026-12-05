import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { APP_CONFIG } from '../config/app-config';
import {
  NotificationCreate,
  NotificationRecord,
  NotificationUpdate,
  PaginatedResponse,
} from '../http/api-models';

@Injectable({ providedIn: 'root' })
export class NotificationApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject(APP_CONFIG);

  list(limit: number, offset: number): Observable<PaginatedResponse<NotificationRecord>> {
    const params = new HttpParams().set('limit', limit).set('offset', offset);
    return this.http.get<PaginatedResponse<NotificationRecord>>(
      `${this.config.apiBaseUrl}/notifications`,
      { params },
    );
  }

  create(input: NotificationCreate): Observable<NotificationRecord> {
    return this.http.post<NotificationRecord>(`${this.config.apiBaseUrl}/notifications`, input);
  }

  update(id: string, input: NotificationUpdate): Observable<NotificationRecord> {
    return this.http.patch<NotificationRecord>(
      `${this.config.apiBaseUrl}/notifications/${id}`,
      input,
    );
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.config.apiBaseUrl}/notifications/${id}`);
  }
}
