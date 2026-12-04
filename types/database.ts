export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '17.1';
  };
  public: {
    Tables: {
      attendance: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          check_in_time: string;
          checkin_accuracy_meters: number | null;
          checkin_distance_meters: number | null;
          checkin_latitude: number | null;
          checkin_longitude: number | null;
          client_queue_id: string | null;
          created_at: string;
          id: string;
          is_manual_review: boolean;
          is_offline_sync: boolean;
          match_score: number | null;
          notes: string | null;
          offline_captured_at: string | null;
          offline_synced_at: string | null;
          offline_time_source: string | null;
          offline_time_verified: boolean;
          photo_url: string | null;
          schedule_id: string;
          staff_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          check_in_time?: string;
          checkin_accuracy_meters?: number | null;
          checkin_distance_meters?: number | null;
          checkin_latitude?: number | null;
          checkin_longitude?: number | null;
          client_queue_id?: string | null;
          created_at?: string;
          id?: string;
          is_manual_review?: boolean;
          is_offline_sync?: boolean;
          match_score?: number | null;
          notes?: string | null;
          offline_captured_at?: string | null;
          offline_synced_at?: string | null;
          offline_time_source?: string | null;
          offline_time_verified?: boolean;
          photo_url?: string | null;
          schedule_id: string;
          staff_id: string;
          status?: string;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          check_in_time?: string;
          checkin_accuracy_meters?: number | null;
          checkin_distance_meters?: number | null;
          checkin_latitude?: number | null;
          checkin_longitude?: number | null;
          client_queue_id?: string | null;
          created_at?: string;
          id?: string;
          is_manual_review?: boolean;
          is_offline_sync?: boolean;
          match_score?: number | null;
          notes?: string | null;
          offline_captured_at?: string | null;
          offline_synced_at?: string | null;
          offline_time_source?: string | null;
          offline_time_verified?: boolean;
          photo_url?: string | null;
          schedule_id?: string;
          staff_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'attendance_approved_by_fkey';
            columns: ['approved_by'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attendance_schedule_id_fkey';
            columns: ['schedule_id'];
            isOneToOne: false;
            referencedRelation: 'schedule';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attendance_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      audit_log: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          details: NonNullable<Json>;
          entity_id: string | null;
          entity_type: string;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          details?: NonNullable<Json>;
          entity_id?: string | null;
          entity_type: string;
          id?: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          details?: NonNullable<Json>;
          entity_id?: string | null;
          entity_type?: string;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'audit_log_actor_id_fkey';
            columns: ['actor_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      handovers: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          attendance_id: string | null;
          id: string;
          incoming_staff_id: string;
          last_reminded_at: string | null;
          outgoing_schedule_id: string | null;
          outgoing_staff_id: string;
          override_reason: string | null;
          reminder_count: number;
          requested_at: string;
          schedule_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          attendance_id?: string | null;
          id?: string;
          incoming_staff_id: string;
          last_reminded_at?: string | null;
          outgoing_schedule_id?: string | null;
          outgoing_staff_id: string;
          override_reason?: string | null;
          reminder_count?: number;
          requested_at?: string;
          schedule_id: string;
          status?: string;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          attendance_id?: string | null;
          id?: string;
          incoming_staff_id?: string;
          last_reminded_at?: string | null;
          outgoing_schedule_id?: string | null;
          outgoing_staff_id?: string;
          override_reason?: string | null;
          reminder_count?: number;
          requested_at?: string;
          schedule_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'handovers_approved_by_fkey';
            columns: ['approved_by'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'handovers_attendance_id_fkey';
            columns: ['attendance_id'];
            isOneToOne: false;
            referencedRelation: 'attendance';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'handovers_incoming_staff_id_fkey';
            columns: ['incoming_staff_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'handovers_outgoing_staff_id_fkey';
            columns: ['outgoing_staff_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'handovers_schedule_id_fkey';
            columns: ['schedule_id'];
            isOneToOne: false;
            referencedRelation: 'schedule';
            referencedColumns: ['id'];
          },
        ];
      };
      google_sheets_sync_config: {
        Row: {
          created_at: string;
          enabled: boolean;
          id: number;
          last_sync_error: string;
          last_sync_status: string;
          last_synced_at: string | null;
          last_synced_month: string;
          service_account_json: string;
          spreadsheet_id: string;
          spreadsheet_url: string;
          sync_secret: string;
          updated_at: string;
          updated_by: string | null;
          webhook_url: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          enabled?: boolean;
          id?: number;
          last_sync_error?: string;
          last_sync_status?: string;
          last_synced_at?: string | null;
          last_synced_month?: string;
          service_account_json?: string;
          spreadsheet_id?: string;
          spreadsheet_url?: string;
          sync_secret?: string;
          updated_at?: string;
          updated_by?: string | null;
          webhook_url?: string;
        };
        Update: {
          created_at?: string;
          enabled?: boolean;
          id?: number;
          last_sync_error?: string;
          last_sync_status?: string;
          last_synced_at?: string | null;
          last_synced_month?: string;
          service_account_json?: string;
          spreadsheet_id?: string;
          spreadsheet_url?: string;
          sync_secret?: string;
          updated_at?: string;
          updated_by?: string | null;
          webhook_url?: string;
        };
        Relationships: [];
      };
      ledger_entries: {
        Row: {
          created_at: string;
          created_by: string | null;
          entry_date: string;
          from_staff_id: string;
          id: string;
          is_paid_favour: boolean;
          minutes: number;
          reason: string;
          schedule_id: string | null;
          settled: boolean;
          source: string;
          split_group_id: string | null;
          swap_request_id: string | null;
          to_staff_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          entry_date: string;
          from_staff_id: string;
          id?: string;
          is_paid_favour?: boolean;
          minutes: number;
          reason: string;
          schedule_id?: string | null;
          settled?: boolean;
          source: string;
          split_group_id?: string | null;
          swap_request_id?: string | null;
          to_staff_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          entry_date?: string;
          from_staff_id?: string;
          id?: string;
          is_paid_favour?: boolean;
          minutes?: number;
          reason?: string;
          schedule_id?: string | null;
          settled?: boolean;
          source?: string;
          split_group_id?: string | null;
          swap_request_id?: string | null;
          to_staff_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'ledger_entries_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ledger_entries_from_staff_id_fkey';
            columns: ['from_staff_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ledger_entries_schedule_id_fkey';
            columns: ['schedule_id'];
            isOneToOne: false;
            referencedRelation: 'schedule';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ledger_entries_swap_request_id_fkey';
            columns: ['swap_request_id'];
            isOneToOne: false;
            referencedRelation: 'swap_requests';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ledger_entries_to_staff_id_fkey';
            columns: ['to_staff_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      notifications: {
        Row: {
          body: string;
          created_at: string;
          id: string;
          payload: NonNullable<Json>;
          read_at: string | null;
          title: string;
          type: string;
          user_id: string;
          voice_text: string | null;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          id?: string;
          payload?: NonNullable<Json>;
          read_at?: string | null;
          title: string;
          type: string;
          user_id: string;
          voice_text?: string | null;
        };
        Update: {
          body?: string;
          created_at?: string;
          id?: string;
          payload?: NonNullable<Json>;
          read_at?: string | null;
          title?: string;
          type?: string;
          user_id?: string;
          voice_text?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'notifications_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      notification_deliveries: {
        Row: {
          acknowledged_at: string | null;
          channel: string;
          created_at: string;
          endpoint_host: string | null;
          error_message: string | null;
          event_type: string;
          id: string;
          notification_id: string | null;
          reminder_key: string | null;
          schedule_id: string | null;
          status: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          acknowledged_at?: string | null;
          channel: string;
          created_at?: string;
          endpoint_host?: string | null;
          error_message?: string | null;
          event_type: string;
          id?: string;
          notification_id?: string | null;
          reminder_key?: string | null;
          schedule_id?: string | null;
          status: string;
          user_id: string;
        };
        Update: {
          acknowledged_at?: string | null;
          channel?: string;
          created_at?: string;
          endpoint_host?: string | null;
          error_message?: string | null;
          event_type?: string;
          id?: string;
          notification_id?: string | null;
          reminder_key?: string | null;
          schedule_id?: string | null;
          status?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          auth_key: string;
          created_at: string;
          endpoint: string;
          id: string;
          p256dh: string;
          user_agent: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          auth_key: string;
          created_at?: string;
          endpoint: string;
          id?: string;
          p256dh: string;
          user_agent?: string | null;
          user_id: string;
        };
        Update: {
          auth_key?: string;
          created_at?: string;
          endpoint?: string;
          id?: string;
          p256dh?: string;
          user_agent?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'push_subscriptions_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      schedule: {
        Row: {
          actual_end_at: string | null;
          actual_start_at: string | null;
          assigned_staff_id: string | null;
          auto_closed_at: string | null;
          created_at: string;
          custom_end_time: string | null;
          custom_start_time: string | null;
          id: string;
          is_friday_closed: boolean;
          is_late: boolean;
          late_minutes: number;
          note: string | null;
          original_staff_id: string | null;
          shift_code: string;
          shift_date: string;
          split_group_id: string | null;
          split_role: string | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          actual_end_at?: string | null;
          actual_start_at?: string | null;
          assigned_staff_id?: string | null;
          auto_closed_at?: string | null;
          created_at?: string;
          custom_end_time?: string | null;
          custom_start_time?: string | null;
          id?: string;
          is_friday_closed?: boolean;
          is_late?: boolean;
          late_minutes?: number;
          note?: string | null;
          original_staff_id?: string | null;
          shift_code: string;
          shift_date: string;
          split_group_id?: string | null;
          split_role?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          actual_end_at?: string | null;
          actual_start_at?: string | null;
          assigned_staff_id?: string | null;
          auto_closed_at?: string | null;
          created_at?: string;
          custom_end_time?: string | null;
          custom_start_time?: string | null;
          id?: string;
          is_friday_closed?: boolean;
          is_late?: boolean;
          late_minutes?: number;
          note?: string | null;
          original_staff_id?: string | null;
          shift_code?: string;
          shift_date?: string;
          split_group_id?: string | null;
          split_role?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'schedule_assigned_staff_id_fkey';
            columns: ['assigned_staff_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'schedule_original_staff_id_fkey';
            columns: ['original_staff_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'schedule_shift_code_fkey';
            columns: ['shift_code'];
            isOneToOne: false;
            referencedRelation: 'shifts';
            referencedColumns: ['code'];
          },
        ];
      };
      shifts: {
        Row: {
          code: string;
          end_time: string;
          label: string;
          requires_handover: boolean;
          sort_order: number;
          start_time: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          end_time: string;
          label: string;
          requires_handover: boolean;
          sort_order: number;
          start_time: string;
        };
        Update: {
          code?: string;
          end_time?: string;
          label?: string;
          requires_handover?: boolean;
          sort_order?: number;
          start_time?: string;
        };
        Relationships: [];
      };
      staff_public_profiles: {
        Row: {
          active: boolean;
          id: string;
          name: string;
          photo_url: string | null;
          role: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          id: string;
          name: string;
          photo_url?: string | null;
          role: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          id?: string;
          name?: string;
          photo_url?: string | null;
          role?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'staff_public_profiles_id_fkey';
            columns: ['id'];
            isOneToOne: true;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      swap_requests: {
        Row: {
          accepted_by_id: string | null;
          admin_action_reason: string | null;
          created_at: string;
          declined_by_ids: string[];
          expires_at: string | null;
          id: string;
          reason: string;
          requester_id: string;
          resolved_by: string | null;
          responded_at: string | null;
          schedule_id: string;
          shift_code: string;
          shift_date: string;
          status: string;
          target_staff_id: string | null;
          target_staff_ids: string[];
        };
        ComputedFields: never;
        Insert: {
          accepted_by_id?: string | null;
          admin_action_reason?: string | null;
          created_at?: string;
          declined_by_ids?: string[];
          expires_at?: string | null;
          id?: string;
          reason: string;
          requester_id: string;
          resolved_by?: string | null;
          responded_at?: string | null;
          schedule_id: string;
          shift_code: string;
          shift_date: string;
          status?: string;
          target_staff_id?: string | null;
          target_staff_ids?: string[];
        };
        Update: {
          accepted_by_id?: string | null;
          admin_action_reason?: string | null;
          created_at?: string;
          declined_by_ids?: string[];
          expires_at?: string | null;
          id?: string;
          reason?: string;
          requester_id?: string;
          resolved_by?: string | null;
          responded_at?: string | null;
          schedule_id?: string;
          shift_code?: string;
          shift_date?: string;
          status?: string;
          target_staff_id?: string | null;
          target_staff_ids?: string[];
        };
        Relationships: [
          {
            foreignKeyName: 'swap_requests_accepted_by_id_fkey';
            columns: ['accepted_by_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'swap_requests_requester_id_fkey';
            columns: ['requester_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'swap_requests_schedule_id_fkey';
            columns: ['schedule_id'];
            isOneToOne: false;
            referencedRelation: 'schedule';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'swap_requests_shift_code_fkey';
            columns: ['shift_code'];
            isOneToOne: false;
            referencedRelation: 'shifts';
            referencedColumns: ['code'];
          },
          {
            foreignKeyName: 'swap_requests_target_staff_id_fkey';
            columns: ['target_staff_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      team_activity_feed: {
        Row: {
          actor_id: string;
          actor_name: string;
          created_at: string;
          detail: string | null;
          event_type: string;
          id: string;
          shift_code: string | null;
          shift_date: string;
          summary: string;
          tone: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id: string;
          actor_name: string;
          created_at?: string;
          detail?: string | null;
          event_type: string;
          id?: string;
          shift_code?: string | null;
          shift_date: string;
          summary: string;
          tone?: string;
        };
        Update: {
          actor_id?: string;
          actor_name?: string;
          created_at?: string;
          detail?: string | null;
          event_type?: string;
          id?: string;
          shift_code?: string | null;
          shift_date?: string;
          summary?: string;
          tone?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'team_activity_feed_actor_id_fkey';
            columns: ['actor_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'team_activity_feed_shift_code_fkey';
            columns: ['shift_code'];
            isOneToOne: false;
            referencedRelation: 'shifts';
            referencedColumns: ['code'];
          },
        ];
      };
      users: {
        Row: {
          active: boolean;
          biometric_consent_at: string | null;
          biometric_consent_version: string | null;
          can_enter_daily_settlement: boolean;
          created_at: string;
          face_embedding: Json | null;
          face_enrolled_at: string | null;
          face_enrolled_by: string | null;
          face_sample_count: number;
          id: string;
          monthly_base_salary_bdt: number;
          name: string;
          phone: string;
          photo_url: string | null;
          pin_hash: string | null;
          pin_updated_at: string | null;
          role: string;
          updated_at: string;
          voice_alerts_enabled: boolean;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          biometric_consent_at?: string | null;
          biometric_consent_version?: string | null;
          can_enter_daily_settlement?: boolean;
          created_at?: string;
          face_embedding?: Json | null;
          face_enrolled_at?: string | null;
          face_enrolled_by?: string | null;
          face_sample_count?: number;
          id: string;
          monthly_base_salary_bdt?: number;
          name: string;
          phone: string;
          photo_url?: string | null;
          pin_hash?: string | null;
          pin_updated_at?: string | null;
          role: string;
          updated_at?: string;
          voice_alerts_enabled?: boolean;
        };
        Update: {
          active?: boolean;
          biometric_consent_at?: string | null;
          biometric_consent_version?: string | null;
          can_enter_daily_settlement?: boolean;
          created_at?: string;
          face_embedding?: Json | null;
          face_enrolled_at?: string | null;
          face_enrolled_by?: string | null;
          face_sample_count?: number;
          id?: string;
          monthly_base_salary_bdt?: number;
          name?: string;
          phone?: string;
          photo_url?: string | null;
          pin_hash?: string | null;
          pin_updated_at?: string | null;
          role?: string;
          updated_at?: string;
          voice_alerts_enabled?: boolean;
        };
        Relationships: [];
      };
      shop_settings: {
        Row: {
          face_match_threshold: number;
          face_rate_limit_window_minutes: number;
          failed_attempts_before_manual_review: number;
          geofence_enabled: boolean;
          handover_timeout_minutes: number;
          id: number;
          max_face_attempts_per_window: number;
          shift_reminder_minutes: number;
          shop_close_time: string;
          shop_latitude: number | null;
          shop_location_label: string;
          shop_longitude: number | null;
          shop_open_time: string;
          shop_radius_meters: number;
          swap_expiry_minutes_before_shift: number;
          updated_at: string;
          updated_by: string | null;
          voice_reminder_text: string;
        };
        ComputedFields: never;
        Insert: {
          face_match_threshold?: number;
          face_rate_limit_window_minutes?: number;
          failed_attempts_before_manual_review?: number;
          geofence_enabled?: boolean;
          handover_timeout_minutes?: number;
          id?: number;
          max_face_attempts_per_window?: number;
          shift_reminder_minutes?: number;
          shop_close_time?: string;
          shop_latitude?: number | null;
          shop_location_label?: string;
          shop_longitude?: number | null;
          shop_open_time?: string;
          shop_radius_meters?: number;
          swap_expiry_minutes_before_shift?: number;
          updated_at?: string;
          updated_by?: string | null;
          voice_reminder_text?: string;
        };
        Update: {
          face_match_threshold?: number;
          face_rate_limit_window_minutes?: number;
          failed_attempts_before_manual_review?: number;
          geofence_enabled?: boolean;
          handover_timeout_minutes?: number;
          id?: number;
          max_face_attempts_per_window?: number;
          shift_reminder_minutes?: number;
          shop_close_time?: string;
          shop_latitude?: number | null;
          shop_location_label?: string;
          shop_longitude?: number | null;
          shop_open_time?: string;
          shop_radius_meters?: number;
          swap_expiry_minutes_before_shift?: number;
          updated_at?: string;
          updated_by?: string | null;
          voice_reminder_text?: string;
        };
        Relationships: [];
      };
      face_scan_attempts: {
        Row: {
          client_meta: NonNullable<Json>;
          created_at: string;
          id: string;
          liveness_passed: boolean;
          liveness_reason: string | null;
          match_score: number | null;
          photo_path: string | null;
          result: string;
          schedule_id: string | null;
          staff_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_meta?: NonNullable<Json>;
          created_at?: string;
          id?: string;
          liveness_passed?: boolean;
          liveness_reason?: string | null;
          match_score?: number | null;
          photo_path?: string | null;
          result: string;
          schedule_id?: string | null;
          staff_id: string;
        };
        Update: {
          client_meta?: NonNullable<Json>;
          created_at?: string;
          id?: string;
          liveness_passed?: boolean;
          liveness_reason?: string | null;
          match_score?: number | null;
          photo_path?: string | null;
          result?: string;
          schedule_id?: string | null;
          staff_id?: string;
        };
        Relationships: [];
      };
      monthly_closures: {
        Row: {
          is_locked: boolean;
          lock_reason: string;
          locked_at: string;
          locked_by: string | null;
          month_key: string;
          snapshot_json: NonNullable<Json>;
          unlock_reason: string | null;
          unlocked_at: string | null;
          unlocked_by: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          is_locked?: boolean;
          lock_reason: string;
          locked_at?: string;
          locked_by?: string | null;
          month_key: string;
          snapshot_json?: NonNullable<Json>;
          unlock_reason?: string | null;
          unlocked_at?: string | null;
          unlocked_by?: string | null;
          updated_at?: string;
        };
        Update: {
          is_locked?: boolean;
          lock_reason?: string;
          locked_at?: string;
          locked_by?: string | null;
          month_key?: string;
          snapshot_json?: NonNullable<Json>;
          unlock_reason?: string | null;
          unlocked_at?: string | null;
          unlocked_by?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      daily_money_settlements: {
        Row: {
          bazar_bdt: number;
          bill_notes: string;
          cash_in_bdt: number;
          created_at: string;
          created_by: string | null;
          daily_utility_bdt: number;
          electricity_bill_bdt: number;
          employ_misc_bdt: number;
          employ_payouts_bdt: number;
          employ_total_bdt: number;
          entered_by_role: string;
          id: string;
          is_admin_verified: boolean;
          month_key: string;
          notes: string;
          opening_cash_override_bdt: number | null;
          settlement_date: string;
          shop_rent_bdt: number;
          today_savings_bdt: number;
          updated_at: string;
          updated_by: string | null;
          utility_total_bdt: number;
          verified_at: string | null;
          verified_by: string | null;
          water_bill_bdt: number;
        };
        ComputedFields: never;
        Insert: {
          bazar_bdt?: number;
          bill_notes?: string;
          cash_in_bdt?: number;
          created_at?: string;
          created_by?: string | null;
          daily_utility_bdt?: number;
          electricity_bill_bdt?: number;
          employ_misc_bdt?: number;
          employ_payouts_bdt?: number;
          entered_by_role?: string;
          id?: string;
          is_admin_verified?: boolean;
          month_key?: string;
          notes?: string;
          opening_cash_override_bdt?: number | null;
          settlement_date: string;
          shop_rent_bdt?: number;
          today_savings_bdt?: number;
          updated_at?: string;
          updated_by?: string | null;
          verified_at?: string | null;
          verified_by?: string | null;
          water_bill_bdt?: number;
        };
        Update: {
          bazar_bdt?: number;
          bill_notes?: string;
          cash_in_bdt?: number;
          created_at?: string;
          created_by?: string | null;
          daily_utility_bdt?: number;
          electricity_bill_bdt?: number;
          employ_misc_bdt?: number;
          employ_payouts_bdt?: number;
          entered_by_role?: string;
          id?: string;
          is_admin_verified?: boolean;
          month_key?: string;
          notes?: string;
          opening_cash_override_bdt?: number | null;
          settlement_date?: string;
          shop_rent_bdt?: number;
          today_savings_bdt?: number;
          updated_at?: string;
          updated_by?: string | null;
          verified_at?: string | null;
          verified_by?: string | null;
          water_bill_bdt?: number;
        };
        Relationships: [];
      };
      money_staff_payouts: {
        Row: {
          amount_bdt: number;
          created_at: string;
          created_by: string | null;
          employee_id: string | null;
          id: string;
          month_key: string;
          notes: string;
          payout_date: string;
          payout_type: string;
          settlement_id: string | null;
          staff_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_bdt: number;
          created_at?: string;
          created_by?: string | null;
          employee_id?: string | null;
          id?: string;
          month_key?: string;
          notes?: string;
          payout_date: string;
          payout_type: string;
          settlement_id?: string | null;
          staff_id?: string | null;
          updated_at?: string;
        };
        Update: {
          amount_bdt?: number;
          created_at?: string;
          created_by?: string | null;
          employee_id?: string | null;
          id?: string;
          month_key?: string;
          notes?: string;
          payout_date?: string;
          payout_type?: string;
          settlement_id?: string | null;
          staff_id?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      shop_employees: {
        Row: {
          active: boolean;
          created_at: string;
          created_by: string | null;
          designation: string;
          id: string;
          monthly_base_salary_bdt: number;
          name: string;
          phone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          designation?: string;
          id?: string;
          monthly_base_salary_bdt?: number;
          name: string;
          phone?: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          designation?: string;
          id?: string;
          monthly_base_salary_bdt?: number;
          name?: string;
          phone?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
