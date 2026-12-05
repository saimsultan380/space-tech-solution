export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      _rls_policy_backup_20260829: {
        Row: {
          backed_up_at: string | null
          cmd: string | null
          permissive: string | null
          policyname: unknown
          qual: string | null
          roles: unknown[] | null
          schemaname: unknown
          tablename: unknown
          with_check: string | null
        }
        ComputedFields: never
        Insert: {
          backed_up_at?: string | null
          cmd?: string | null
          permissive?: string | null
          policyname?: unknown
          qual?: string | null
          roles?: unknown[] | null
          schemaname?: unknown
          tablename?: unknown
          with_check?: string | null
        }
        Update: {
          backed_up_at?: string | null
          cmd?: string | null
          permissive?: string | null
          policyname?: unknown
          qual?: string | null
          roles?: unknown[] | null
          schemaname?: unknown
          tablename?: unknown
          with_check?: string | null
        }
        Relationships: []
      }
      agent_names: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      attendance: {
        Row: {
          check_in: string
          check_out: string | null
          created_at: string
          date: string
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          check_in?: string
          check_out?: string | null
          created_at?: string
          date?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          check_in?: string
          check_out?: string | null
          created_at?: string
          date?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_notifications: {
        Row: {
          date: string
          id: string
          notification_type: string
          sent_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          date: string
          id?: string
          notification_type: string
          sent_at?: string
          user_id: string
        }
        Update: {
          date?: string
          id?: string
          notification_type?: string
          sent_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_settings: {
        Row: {
          allow_early_checkout: boolean
          auto_leave_after_minutes: number
          auto_leave_enabled: boolean
          auto_leave_type: string
          checkout_grace_minutes: number
          checkout_latest_time: string
          created_at: string
          dashboard_login_end_time: string
          dashboard_login_start_time: string
          early_checkout_minutes: number
          enforce_office_hours: boolean
          id: number
          late_after_time: string
          notify_after_minutes: number
          shift_end_time: string
          shift_start_time: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allow_early_checkout?: boolean
          auto_leave_after_minutes?: number
          auto_leave_enabled?: boolean
          auto_leave_type?: string
          checkout_grace_minutes?: number
          checkout_latest_time?: string
          created_at?: string
          dashboard_login_end_time?: string
          dashboard_login_start_time?: string
          early_checkout_minutes?: number
          enforce_office_hours?: boolean
          id?: number
          late_after_time?: string
          notify_after_minutes?: number
          shift_end_time?: string
          shift_start_time?: string
          updated_at?: string
        }
        Update: {
          allow_early_checkout?: boolean
          auto_leave_after_minutes?: number
          auto_leave_enabled?: boolean
          auto_leave_type?: string
          checkout_grace_minutes?: number
          checkout_latest_time?: string
          created_at?: string
          dashboard_login_end_time?: string
          dashboard_login_start_time?: string
          early_checkout_minutes?: number
          enforce_office_hours?: boolean
          id?: number
          late_after_time?: string
          notify_after_minutes?: number
          shift_end_time?: string
          shift_start_time?: string
          updated_at?: string
        }
        Relationships: []
      }
      banks: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      biometric_sync_log: {
        Row: {
          created_at: string | null
          error_message: string | null
          id: string
          machine_id: string
          records_failed: number | null
          records_fetched: number | null
          records_processed: number | null
          status: string | null
          sync_completed_at: string | null
          sync_started_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          error_message?: string | null
          id?: string
          machine_id: string
          records_failed?: number | null
          records_fetched?: number | null
          records_processed?: number | null
          status?: string | null
          sync_completed_at?: string | null
          sync_started_at: string
        }
        Update: {
          created_at?: string | null
          error_message?: string | null
          id?: string
          machine_id?: string
          records_failed?: number | null
          records_fetched?: number | null
          records_processed?: number | null
          status?: string | null
          sync_completed_at?: string | null
          sync_started_at?: string
        }
        Relationships: []
      }
      biometric_user_mapping: {
        Row: {
          created_at: string | null
          enrolled_at: string | null
          id: string
          is_active: boolean | null
          last_synced_at: string | null
          machine_id: string | null
          machine_user_id: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          enrolled_at?: string | null
          id?: string
          is_active?: boolean | null
          last_synced_at?: string | null
          machine_id?: string | null
          machine_user_id: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          enrolled_at?: string | null
          id?: string
          is_active?: boolean | null
          last_synced_at?: string | null
          machine_id?: string | null
          machine_user_id?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "biometric_user_mapping_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      call_setup_charges: {
        Row: {
          amount: number
          created_at: string
          ends_on: string
          id: string
          starts_on: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          ends_on: string
          id?: string
          starts_on: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          ends_on?: string
          id?: string
          starts_on?: string
          updated_at?: string
        }
        Relationships: []
      }
      chargeback_activity: {
        Row: {
          actor_id: string | null
          chargeback_id: string
          created_at: string
          details: string | null
          event_type: string
          id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          chargeback_id: string
          created_at?: string
          details?: string | null
          event_type: string
          id?: string
        }
        Update: {
          actor_id?: string | null
          chargeback_id?: string
          created_at?: string
          details?: string | null
          event_type?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chargeback_activity_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chargeback_activity_chargeback_id_fkey"
            columns: ["chargeback_id"]
            isOneToOne: false
            referencedRelation: "chargebacks"
            referencedColumns: ["id"]
          },
        ]
      }
      chargeback_notes: {
        Row: {
          chargeback_id: string
          content: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          chargeback_id: string
          content: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          chargeback_id?: string
          content?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chargeback_notes_chargeback_id_fkey"
            columns: ["chargeback_id"]
            isOneToOne: false
            referencedRelation: "chargebacks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chargeback_notes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      chargebacks: {
        Row: {
          assigned_to: string | null
          created_at: string
          date: string
          id: string
          priority: string
          reason: string
          sale_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          created_at?: string
          date?: string
          id?: string
          priority?: string
          reason?: string
          sale_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          date?: string
          id?: string
          priority?: string
          reason?: string
          sale_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chargebacks_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chargebacks_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_channel_members: {
        Row: {
          channel_id: string
          id: string
          joined_at: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          channel_id: string
          id?: string
          joined_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          channel_id?: string
          id?: string
          joined_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_channel_members_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "chat_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_channel_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_channels: {
        Row: {
          avatar_url: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          description: string
          id: string
          is_direct: boolean
          last_message_at: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string
          id?: string
          is_direct?: boolean
          last_message_at?: string
          name: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string
          id?: string
          is_direct?: boolean
          last_message_at?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_channels_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_events: {
        Row: {
          channel_id: string | null
          created_at: string
          creator_id: string | null
          description: string | null
          event_date: string
          id: string
          is_reminder_sent: boolean | null
          title: string
        }
        ComputedFields: never
        Insert: {
          channel_id?: string | null
          created_at?: string
          creator_id?: string | null
          description?: string | null
          event_date: string
          id?: string
          is_reminder_sent?: boolean | null
          title: string
        }
        Update: {
          channel_id?: string | null
          created_at?: string
          creator_id?: string | null
          description?: string | null
          event_date?: string
          id?: string
          is_reminder_sent?: boolean | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_events_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "chat_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_events_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          attachment_name: string | null
          attachment_size: number | null
          attachment_type: string | null
          attachment_url: string | null
          channel_id: string
          content: string
          created_at: string
          deleted_at: string | null
          id: string
          is_deleted: boolean
          is_edited: boolean
          is_pinned: boolean | null
          reply_to_id: string | null
          sender_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          attachment_name?: string | null
          attachment_size?: number | null
          attachment_type?: string | null
          attachment_url?: string | null
          channel_id: string
          content: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_deleted?: boolean
          is_edited?: boolean
          is_pinned?: boolean | null
          reply_to_id?: string | null
          sender_id: string
          updated_at?: string | null
        }
        Update: {
          attachment_name?: string | null
          attachment_size?: number | null
          attachment_type?: string | null
          attachment_url?: string | null
          channel_id?: string
          content?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_deleted?: boolean
          is_edited?: boolean
          is_pinned?: boolean | null
          reply_to_id?: string | null
          sender_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "chat_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      company_settings: {
        Row: {
          active_tab_color: string | null
          active_tab_text_color: string | null
          address_line: string
          button_color: string | null
          button_text_color: string | null
          chat_bot_bubble_color: string | null
          chat_bot_bubble_text_color: string | null
          chat_user_bubble_color: string | null
          chat_user_bubble_text_color: string | null
          company_name: string
          contact_email: string
          id: number
          logo_url: string | null
          shell_bg_color: string | null
          shell_text_color: string | null
          sidebar_color: string | null
          sidebar_text_color: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_tab_color?: string | null
          active_tab_text_color?: string | null
          address_line?: string
          button_color?: string | null
          button_text_color?: string | null
          chat_bot_bubble_color?: string | null
          chat_bot_bubble_text_color?: string | null
          chat_user_bubble_color?: string | null
          chat_user_bubble_text_color?: string | null
          company_name?: string
          contact_email?: string
          id?: number
          logo_url?: string | null
          shell_bg_color?: string | null
          shell_text_color?: string | null
          sidebar_color?: string | null
          sidebar_text_color?: string | null
          updated_at?: string
        }
        Update: {
          active_tab_color?: string | null
          active_tab_text_color?: string | null
          address_line?: string
          button_color?: string | null
          button_text_color?: string | null
          chat_bot_bubble_color?: string | null
          chat_bot_bubble_text_color?: string | null
          chat_user_bubble_color?: string | null
          chat_user_bubble_text_color?: string | null
          company_name?: string
          contact_email?: string
          id?: number
          logo_url?: string | null
          shell_bg_color?: string | null
          shell_text_color?: string | null
          sidebar_color?: string | null
          sidebar_text_color?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      customers: {
        Row: {
          account_no: string
          address: string
          cnic: string
          created_at: string
          created_by: string
          deleted_at: string | null
          dob: string | null
          email: string
          id: string
          name: string
          phone: string
          source: string
          ssn_encrypted: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_no?: string
          address?: string
          cnic?: string
          created_at?: string
          created_by: string
          deleted_at?: string | null
          dob?: string | null
          email: string
          id?: string
          name: string
          phone: string
          source?: string
          ssn_encrypted?: string
          updated_at?: string
        }
        Update: {
          account_no?: string
          address?: string
          cnic?: string
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          dob?: string | null
          email?: string
          id?: string
          name?: string
          phone?: string
          source?: string
          ssn_encrypted?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_call_logs: {
        Row: {
          agent_id: string
          created_at: string
          id: string
          log_date: string
          screenshot_path: string | null
          total_calls: number
          total_sales: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          created_at?: string
          id?: string
          log_date: string
          screenshot_path?: string | null
          total_calls: number
          total_sales: number
          updated_at?: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          id?: string
          log_date?: string
          screenshot_path?: string | null
          total_calls?: number
          total_sales?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_call_logs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      face_auth_logs: {
        Row: {
          attempt_at: string
          confidence_score: number | null
          created_at: string
          error_message: string | null
          id: string
          ip_address: unknown
          success: boolean
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_at?: string
          confidence_score?: number | null
          created_at?: string
          error_message?: string | null
          id?: string
          ip_address?: unknown
          success: boolean
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          attempt_at?: string
          confidence_score?: number | null
          created_at?: string
          error_message?: string | null
          id?: string
          ip_address?: unknown
          success?: boolean
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "face_auth_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      leaves: {
        Row: {
          approver_id: string | null
          approver_notes: string | null
          created_at: string
          end_date: string
          id: string
          reason: string
          source: string
          start_date: string
          status: string
          type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          approver_id?: string | null
          approver_notes?: string | null
          created_at?: string
          end_date: string
          id?: string
          reason?: string
          source?: string
          start_date: string
          status?: string
          type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          approver_id?: string | null
          approver_notes?: string | null
          created_at?: string
          end_date?: string
          id?: string
          reason?: string
          source?: string
          start_date?: string
          status?: string
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "leaves_approver_id_fkey"
            columns: ["approver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leaves_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      login_logs: {
        Row: {
          created_at: string
          id: string
          ip_address: string | null
          login_at: string
          metadata: Json | null
          reason: string | null
          status: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          ip_address?: string | null
          login_at?: string
          metadata?: Json | null
          reason?: string | null
          status: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          ip_address?: string | null
          login_at?: string
          metadata?: Json | null
          reason?: string | null
          status?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "login_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_budget_transactions: {
        Row: {
          amount: number
          campaign_id: string
          created_at: string
          id: string
          note: string
          performed_by: string
          transaction_date: string
          type: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          campaign_id: string
          created_at?: string
          id?: string
          note?: string
          performed_by: string
          transaction_date?: string
          type: string
        }
        Update: {
          amount?: number
          campaign_id?: string
          created_at?: string
          id?: string
          note?: string
          performed_by?: string
          transaction_date?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_budget_transactions_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "marketing_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_budget_transactions_performed_by_fkey"
            columns: ["performed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_campaigns: {
        Row: {
          assigned_to: string | null
          created_at: string
          created_by: string
          end_date: string
          id: string
          name: string
          notes: string
          start_date: string
          status: string
          total_budget: number
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          created_at?: string
          created_by: string
          end_date: string
          id?: string
          name: string
          notes?: string
          start_date: string
          status?: string
          total_budget?: number
          type: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          created_by?: string
          end_date?: string
          id?: string
          name?: string
          notes?: string
          start_date?: string
          status?: string
          total_budget?: number
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_campaigns_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_campaigns_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_daily_call_logs: {
        Row: {
          calls_made: number
          campaign_id: string
          cost_per_call: number
          created_at: string
          created_by: string
          id: string
          log_date: string
          notes: string
          total_daily_cost: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          calls_made?: number
          campaign_id: string
          cost_per_call?: number
          created_at?: string
          created_by: string
          id?: string
          log_date: string
          notes?: string
          total_daily_cost?: never
          updated_at?: string
          user_id: string
        }
        Update: {
          calls_made?: number
          campaign_id?: string
          cost_per_call?: number
          created_at?: string
          created_by?: string
          id?: string
          log_date?: string
          notes?: string
          total_daily_cost?: never
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_daily_call_logs_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "marketing_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_daily_call_logs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_daily_call_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_daily_campaign_budgets: {
        Row: {
          budget_date: string
          campaign_id: string
          created_at: string
          created_by: string
          daily_budget_allocated: number
          daily_spent_manual: number | null
          id: string
          notes: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          budget_date: string
          campaign_id: string
          created_at?: string
          created_by: string
          daily_budget_allocated?: number
          daily_spent_manual?: number | null
          id?: string
          notes?: string
          updated_at?: string
        }
        Update: {
          budget_date?: string
          campaign_id?: string
          created_at?: string
          created_by?: string
          daily_budget_allocated?: number
          daily_spent_manual?: number | null
          id?: string
          notes?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_daily_campaign_budgets_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "marketing_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_daily_campaign_budgets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_entries: {
        Row: {
          budget_assigned: number
          calls_landed: number
          campaign: string
          created_at: string
          created_by: string
          dropped_calls: number
          entry_date: string
          id: string
          sales_acquired: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          budget_assigned?: number
          calls_landed?: number
          campaign: string
          created_at?: string
          created_by: string
          dropped_calls?: number
          entry_date: string
          id?: string
          sales_acquired?: number
          updated_at?: string
        }
        Update: {
          budget_assigned?: number
          calls_landed?: number
          campaign?: string
          created_at?: string
          created_by?: string
          dropped_calls?: number
          entry_date?: string
          id?: string
          sales_acquired?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_entries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      merchant_names: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      notes: {
        Row: {
          content: string
          created_at: string
          customer_id: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          is_important: boolean
          sale_id: string | null
          type: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          customer_id?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_important?: boolean
          sale_id?: string | null
          type?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          customer_id?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_important?: boolean
          sale_id?: string | null
          type?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          id: string
          is_read: boolean
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          is_read?: boolean
          title: string
          type?: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          is_read?: boolean
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          account_holder_name: string | null
          account_number_encrypted: string | null
          amount: number
          bank_name: string | null
          billing_address: string | null
          card_cvv_encrypted: string | null
          card_exp: string | null
          card_last_four: string | null
          charge_card: boolean
          created_at: string
          customer_id: string
          encrypted_details: string
          id: string
          merchant_name: string | null
          method: string
          routing_number_encrypted: string | null
          sale_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_holder_name?: string | null
          account_number_encrypted?: string | null
          amount?: number
          bank_name?: string | null
          billing_address?: string | null
          card_cvv_encrypted?: string | null
          card_exp?: string | null
          card_last_four?: string | null
          charge_card?: boolean
          created_at?: string
          customer_id: string
          encrypted_details?: string
          id?: string
          merchant_name?: string | null
          method: string
          routing_number_encrypted?: string | null
          sale_id: string
          updated_at?: string
        }
        Update: {
          account_holder_name?: string | null
          account_number_encrypted?: string | null
          amount?: number
          bank_name?: string | null
          billing_address?: string | null
          card_cvv_encrypted?: string | null
          card_exp?: string | null
          card_last_four?: string | null
          charge_card?: boolean
          created_at?: string
          customer_id?: string
          encrypted_details?: string
          id?: string
          merchant_name?: string | null
          method?: string
          routing_number_encrypted?: string | null
          sale_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      payslips: {
        Row: {
          address: string | null
          advance: number | null
          allowances: number
          bank_account_no: string | null
          bank_branch: string | null
          basic_salary: number
          bonus: number
          category: string | null
          chargeback_amount: number | null
          cnic_no: string | null
          commission: number | null
          created_at: string
          currency: string
          deductions: number
          department: string | null
          employee_id_display: string | null
          father_name: string | null
          generated_by: string | null
          gross_pay: number | null
          id: string
          job_position: string | null
          joining_date: string | null
          late_attendance: number | null
          leaves: number | null
          monthly_revenue: number | null
          net_pay: number
          paid_through: string | null
          pay_date: string
          pay_days: number | null
          pay_rate: number | null
          pdf_url: string | null
          period_end: string
          period_start: string
          remaining: number | null
          sent_at: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          advance?: number | null
          allowances?: number
          bank_account_no?: string | null
          bank_branch?: string | null
          basic_salary?: number
          bonus?: number
          category?: string | null
          chargeback_amount?: number | null
          cnic_no?: string | null
          commission?: number | null
          created_at?: string
          currency?: string
          deductions?: number
          department?: string | null
          employee_id_display?: string | null
          father_name?: string | null
          generated_by?: string | null
          gross_pay?: number | null
          id?: string
          job_position?: string | null
          joining_date?: string | null
          late_attendance?: number | null
          leaves?: number | null
          monthly_revenue?: number | null
          net_pay?: number
          paid_through?: string | null
          pay_date: string
          pay_days?: number | null
          pay_rate?: number | null
          pdf_url?: string | null
          period_end: string
          period_start: string
          remaining?: number | null
          sent_at?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          address?: string | null
          advance?: number | null
          allowances?: number
          bank_account_no?: string | null
          bank_branch?: string | null
          basic_salary?: number
          bonus?: number
          category?: string | null
          chargeback_amount?: number | null
          cnic_no?: string | null
          commission?: number | null
          created_at?: string
          currency?: string
          deductions?: number
          department?: string | null
          employee_id_display?: string | null
          father_name?: string | null
          generated_by?: string | null
          gross_pay?: number | null
          id?: string
          job_position?: string | null
          joining_date?: string | null
          late_attendance?: number | null
          leaves?: number | null
          monthly_revenue?: number | null
          net_pay?: number
          paid_through?: string | null
          pay_date?: string
          pay_days?: number | null
          pay_rate?: number | null
          pdf_url?: string | null
          period_end?: string
          period_start?: string
          remaining?: number | null
          sent_at?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payslips_generated_by_fkey"
            columns: ["generated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payslips_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_notes: {
        Row: {
          color: string | null
          content: string
          created_at: string
          id: string
          pinned: boolean | null
          title: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          content: string
          created_at?: string
          id?: string
          pinned?: boolean | null
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          color?: string | null
          content?: string
          created_at?: string
          id?: string
          pinned?: boolean | null
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "personal_notes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      processing_accounts: {
        Row: {
          account_holder_name: string
          account_number_encrypted: string
          account_type: string | null
          billing_address: string
          card_number_encrypted: string | null
          created_at: string
          created_by: string
          cvv_encrypted: string | null
          expiration_date: string | null
          id: string
          notes: string | null
          routing_number_encrypted: string
          status: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_holder_name: string
          account_number_encrypted: string
          account_type?: string | null
          billing_address: string
          card_number_encrypted?: string | null
          created_at?: string
          created_by: string
          cvv_encrypted?: string | null
          expiration_date?: string | null
          id?: string
          notes?: string | null
          routing_number_encrypted: string
          status?: string | null
          updated_at?: string
        }
        Update: {
          account_holder_name?: string
          account_number_encrypted?: string
          account_type?: string | null
          billing_address?: string
          card_number_encrypted?: string | null
          created_at?: string
          created_by?: string
          cvv_encrypted?: string | null
          expiration_date?: string | null
          id?: string
          notes?: string | null
          routing_number_encrypted?: string
          status?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "processing_accounts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_attachments: {
        Row: {
          created_at: string
          file_name: string
          file_path: string
          file_url: string
          id: string
          mime_type: string
          sale_id: string
          size_bytes: number
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_path: string
          file_url: string
          id?: string
          mime_type?: string
          sale_id: string
          size_bytes?: number
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          file_path?: string
          file_url?: string
          id?: string
          mime_type?: string
          sale_id?: string
          size_bytes?: number
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sale_attachments_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_attachments_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_charge_requests: {
        Row: {
          agent_id: string
          charging_at: string | null
          created_at: string
          decided_at: string | null
          decline_reason: string | null
          id: string
          merchant_user_id: string | null
          remarks: string | null
          sale_id: string
          status: string
          updated_at: string
          viewed_at: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          charging_at?: string | null
          created_at?: string
          decided_at?: string | null
          decline_reason?: string | null
          id?: string
          merchant_user_id?: string | null
          remarks?: string | null
          sale_id: string
          status?: string
          updated_at?: string
          viewed_at?: string | null
        }
        Update: {
          agent_id?: string
          charging_at?: string | null
          created_at?: string
          decided_at?: string | null
          decline_reason?: string | null
          id?: string
          merchant_user_id?: string | null
          remarks?: string | null
          sale_id?: string
          status?: string
          updated_at?: string
          viewed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sale_charge_requests_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_charge_requests_merchant_user_id_fkey"
            columns: ["merchant_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_charge_requests_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: true
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      sales: {
        Row: {
          account_holder_name: string
          account_status: string
          agent_id: string
          agent_name: string | null
          amount: number
          bill_payment_status: string | null
          billed_month: string
          card_last_four: string | null
          charge_amount: number | null
          charge_email: string | null
          charge_first_name: string | null
          charge_last_name: string | null
          charge_merchant_name: string | null
          charge_phone: string | null
          charged_amount: number
          company_name: string
          created_at: string
          customer_email: string
          customer_id: string
          customer_name: string
          customer_phone: string
          deleted_at: string | null
          discount: number
          dob: string
          expected_next_bill_date: string | null
          guest_pay_enabled: boolean
          guest_pay_link: string | null
          id: string
          merchant_name: string
          next_billing_date: string | null
          other_sale_data: string
          payment_method: string
          payment_status_after_sale: string | null
          policy_holder_name: string
          processing_notes: string
          processor_id: string | null
          sale_date: string | null
          sale_type: string
          sales_notes: string
          sales_raw_data: string
          service_address: string
          ssn_encrypted: string
          status: string
          subtype: string
          updated_at: string
          utility_company_phone: string | null
          utility_company_service_number: string
          vehicle_details: string
        }
        ComputedFields: never
        Insert: {
          account_holder_name?: string
          account_status?: string
          agent_id: string
          agent_name?: string | null
          amount?: number
          bill_payment_status?: string | null
          billed_month: string
          card_last_four?: string | null
          charge_amount?: number | null
          charge_email?: string | null
          charge_first_name?: string | null
          charge_last_name?: string | null
          charge_merchant_name?: string | null
          charge_phone?: string | null
          charged_amount?: number
          company_name: string
          created_at?: string
          customer_email?: string
          customer_id: string
          customer_name?: string
          customer_phone?: string
          deleted_at?: string | null
          discount?: number
          dob?: string
          expected_next_bill_date?: string | null
          guest_pay_enabled?: boolean
          guest_pay_link?: string | null
          id?: string
          merchant_name?: string
          next_billing_date?: string | null
          other_sale_data?: string
          payment_method?: string
          payment_status_after_sale?: string | null
          policy_holder_name?: string
          processing_notes?: string
          processor_id?: string | null
          sale_date?: string | null
          sale_type: string
          sales_notes?: string
          sales_raw_data?: string
          service_address?: string
          ssn_encrypted?: string
          status?: string
          subtype: string
          updated_at?: string
          utility_company_phone?: string | null
          utility_company_service_number?: string
          vehicle_details?: string
        }
        Update: {
          account_holder_name?: string
          account_status?: string
          agent_id?: string
          agent_name?: string | null
          amount?: number
          bill_payment_status?: string | null
          billed_month?: string
          card_last_four?: string | null
          charge_amount?: number | null
          charge_email?: string | null
          charge_first_name?: string | null
          charge_last_name?: string | null
          charge_merchant_name?: string | null
          charge_phone?: string | null
          charged_amount?: number
          company_name?: string
          created_at?: string
          customer_email?: string
          customer_id?: string
          customer_name?: string
          customer_phone?: string
          deleted_at?: string | null
          discount?: number
          dob?: string
          expected_next_bill_date?: string | null
          guest_pay_enabled?: boolean
          guest_pay_link?: string | null
          id?: string
          merchant_name?: string
          next_billing_date?: string | null
          other_sale_data?: string
          payment_method?: string
          payment_status_after_sale?: string | null
          policy_holder_name?: string
          processing_notes?: string
          processor_id?: string | null
          sale_date?: string | null
          sale_type?: string
          sales_notes?: string
          sales_raw_data?: string
          service_address?: string
          ssn_encrypted?: string
          status?: string
          subtype?: string
          updated_at?: string
          utility_company_phone?: string | null
          utility_company_service_number?: string
          vehicle_details?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_processor_id_fkey"
            columns: ["processor_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      temporary_access: {
        Row: {
          created_at: string
          granted_by: string
          id: string
          reason: string | null
          revoked: boolean
          revoked_at: string | null
          revoked_by: string | null
          updated_at: string
          used: boolean
          user_id: string
          valid_from: string
          valid_until: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted_by: string
          id?: string
          reason?: string | null
          revoked?: boolean
          revoked_at?: string | null
          revoked_by?: string | null
          updated_at?: string
          used?: boolean
          user_id: string
          valid_from: string
          valid_until: string
        }
        Update: {
          created_at?: string
          granted_by?: string
          id?: string
          reason?: string | null
          revoked?: boolean
          revoked_at?: string | null
          revoked_by?: string | null
          updated_at?: string
          used?: boolean
          user_id?: string
          valid_from?: string
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "temporary_access_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "temporary_access_revoked_by_fkey"
            columns: ["revoked_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "temporary_access_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_face_data: {
        Row: {
          created_at: string
          device_info: Json | null
          face_descriptor: number[]
          id: string
          is_active: boolean
          last_used_at: string | null
          registered_at: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_info?: Json | null
          face_descriptor: number[]
          id?: string
          is_active?: boolean
          last_used_at?: string | null
          registered_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_info?: Json | null
          face_descriptor?: number[]
          id?: string
          is_active?: boolean
          last_used_at?: string | null
          registered_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_face_data_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          address: string | null
          allowed_modules: string[] | null
          avatar_url: string | null
          bank_account_no: string | null
          bank_branch: string | null
          bank_name: string | null
          basic_salary: number | null
          category: string | null
          cnic: string | null
          company_name: string | null
          created_at: string
          deleted_at: string | null
          department: string | null
          education_degree: string | null
          email: string
          employee_id: string | null
          employment_type: string | null
          father_name: string | null
          full_name: string
          gross_pay: number | null
          id: string
          is_active: boolean
          job_position: string | null
          joining_date: string | null
          paid_through: string | null
          pay_days: number | null
          pay_rate: number | null
          preferred_currency: string | null
          role: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          allowed_modules?: string[] | null
          avatar_url?: string | null
          bank_account_no?: string | null
          bank_branch?: string | null
          bank_name?: string | null
          basic_salary?: number | null
          category?: string | null
          cnic?: string | null
          company_name?: string | null
          created_at?: string
          deleted_at?: string | null
          department?: string | null
          education_degree?: string | null
          email: string
          employee_id?: string | null
          employment_type?: string | null
          father_name?: string | null
          full_name: string
          gross_pay?: number | null
          id: string
          is_active?: boolean
          job_position?: string | null
          joining_date?: string | null
          paid_through?: string | null
          pay_days?: number | null
          pay_rate?: number | null
          preferred_currency?: string | null
          role: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          allowed_modules?: string[] | null
          avatar_url?: string | null
          bank_account_no?: string | null
          bank_branch?: string | null
          bank_name?: string | null
          basic_salary?: number | null
          category?: string | null
          cnic?: string | null
          company_name?: string | null
          created_at?: string
          deleted_at?: string | null
          department?: string | null
          education_degree?: string | null
          email?: string
          employee_id?: string | null
          employment_type?: string | null
          father_name?: string | null
          full_name?: string
          gross_pay?: number | null
          id?: string
          is_active?: boolean
          job_position?: string | null
          joining_date?: string | null
          paid_through?: string | null
          pay_days?: number | null
          pay_rate?: number | null
          preferred_currency?: string | null
          role?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      daily_call_log_stats: {
        Args: {
          p_agent?: string
          p_from?: string
          p_search?: string
          p_to?: string
        }
        Returns: {
          days_logged: number
          total_calls: number
          total_sales: number
        }[]
      }
      daily_call_logs_page: {
        Args: {
          p_agent?: string
          p_from?: string
          p_limit?: number
          p_offset?: number
          p_search?: string
          p_to?: string
        }
        Returns: {
          agent_id: string
          agent_name: string
          id: string
          log_date: string
          screenshot_path: string
          total_calls: number
          total_sales: number
        }[]
      }
      ensure_self_chat: { Args: { p_user_id: string }; Returns: string }
      ensure_user_employee_id: { Args: { p_user_id: string }; Returns: string }
      generate_employee_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_agent_dashboard_stats: {
        Args: { p_agent_id: string; p_month: string }
        Returns: {
          approved_sales: number
          month_revenue: number
          month_sales: number
          pending_sales: number
          rejected_sales: number
          today_revenue: number
          today_sales: number
          total_revenue: number
          total_sales: number
        }[]
      }
      get_agent_monthly_trends: {
        Args: { p_agent_id: string; p_months?: number }
        Returns: {
          month_key: string
          revenue: number
          sales: number
        }[]
      }
      get_agent_performance_stats: {
        Args: { p_agent_id: string }
        Returns: {
          approved_sales: number
          month_revenue: number
          month_sales: number
          quarter_revenue: number
          quarter_sales: number
          rejected_sales: number
          total_chargebacks: number
          total_revenue: number
          total_sales: number
        }[]
      }
      get_attendance_vs_performance: {
        Args: { p_month: string }
        Returns: {
          approved_sales: number
          attendance_days: number
          name: string
        }[]
      }
      get_attendance_vs_performance_range: {
        Args: { p_end: string; p_start: string }
        Returns: {
          approved_sales: number
          attendance_days: number
          name: string
        }[]
      }
      get_chargebacks_per_employee_stats: {
        Args: { target_month: string }
        Returns: {
          agent_id: string
          count: number
          name: string
        }[]
      }
      get_chargebacks_per_employee_stats_range: {
        Args: { p_end: string; p_start: string }
        Returns: {
          agent_id: string
          count: number
          name: string
        }[]
      }
      get_dashboard_analytics: {
        Args: { month_filter?: string }
        Returns: {
          open_chargebacks: number
          pending_leaves: number
          rejected_sales: number
          today_on_leave: number
          total_call_logs: number
          total_chargebacks: number
          total_customers: number
          total_processing_accounts: number
          total_revenue: number
          total_sales: number
        }[]
      }
      get_dashboard_analytics_range: {
        Args: { p_end: string; p_start: string }
        Returns: {
          open_chargebacks: number
          pending_leaves: number
          rejected_sales: number
          today_on_leave: number
          total_call_logs: number
          total_chargebacks: number
          total_customers: number
          total_processing_accounts: number
          total_revenue: number
          total_sales: number
        }[]
      }
      get_direct_message_channel: {
        Args: { other_user_id: string }
        Returns: string
      }
      get_employee_monthly_stats: {
        Args: { p_month: string }
        Returns: {
          approved_sales: number
          call_log_responses: number
          call_setup_charges: number
          call_to_sale_conversion: number
          chargeback_amount: number
          chargeback_ratio: number
          chargebacks: number
          days_present: number
          full_name: string
          id: string
          rejected_sales: number
          revenue: number
          role: string
          total_hours: number
          total_sales: number
        }[]
      }
      get_employee_monthly_stats_range: {
        Args: { p_end: string; p_start: string }
        Returns: {
          approved_sales: number
          call_log_responses: number
          call_setup_charges: number
          call_to_sale_conversion: number
          chargeback_amount: number
          chargeback_ratio: number
          chargebacks: number
          days_present: number
          full_name: string
          id: string
          rejected_sales: number
          revenue: number
          role: string
          total_hours: number
          total_sales: number
        }[]
      }
      get_filtered_chargeback_stats: {
        Args: {
          p_amount_sale_ids?: string[]
          p_assigned_to?: string
          p_assignee_ids?: string[]
          p_from_date?: string
          p_sale_ids?: string[]
          p_search?: string
          p_status?: string
          p_to_date?: string
        }
        Returns: Json
      }
      get_filtered_sales_stats: {
        Args: {
          p_agent_id?: string
          p_from_date?: string
          p_sale_type?: string
          p_search?: string
          p_to_date?: string
        }
        Returns: Json
      }
      get_my_chat_channels: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          created_at: string
          created_by: string
          description: string
          dm_partner_avatar_url: string
          dm_partner_id: string
          dm_partner_name: string
          id: string
          is_direct: boolean
          last_message_at: string
          last_message_content: string
          last_message_created_at: string
          last_message_sender_name: string
          name: string
        }[]
      }
      get_processing_account_counts: {
        Args: { p_account_type?: string; p_from?: string; p_to?: string }
        Returns: Json
      }
      get_processor_dashboard_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          sales_this_week: number
          total_sales: number
          week_recorded_revenue: number
        }[]
      }
      get_revenue_over_time:
        | {
            Args: { period_type?: string }
            Returns: {
              date: string
              revenue: number
            }[]
          }
        | {
            Args: { p_end: string; p_start: string; period_type: string }
            Returns: {
              date: string
              revenue: number
            }[]
          }
      get_sales_leaderboard: {
        Args: Record<PropertyKey, never>
        Returns: {
          agent_id: string
          agent_name: string
          approved_sales: number
          avatar_url: string
          chargebacks: number
          conversion_rate: number
          rank: number
          rejected_sales: number
          revenue: number
          total_sales: number
        }[]
      }
      get_sales_per_agent_stats: {
        Args: { target_month: string }
        Returns: {
          agent_id: string
          approved: number
          name: string
          revenue: number
          total: number
        }[]
      }
      get_sales_per_agent_stats_range: {
        Args: { p_end: string; p_start: string }
        Returns: {
          agent_id: string
          approved: number
          name: string
          revenue: number
          total: number
        }[]
      }
      get_sales_per_processor_stats: {
        Args: { target_month: string }
        Returns: {
          approved: number
          name: string
          processor_id: string
          rejected: number
          total: number
        }[]
      }
      get_sales_per_processor_stats_range: {
        Args: { p_end: string; p_start: string }
        Returns: {
          approved: number
          name: string
          processor_id: string
          rejected: number
          total: number
        }[]
      }
      get_server_time_pakistan: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_user_role: { Args: Record<PropertyKey, never>; Returns: string }
      get_visible_sales_raw_data: {
        Args: { p_sale_id: string }
        Returns: string
      }
      has_temporary_access: { Args: { p_user_id: string }; Returns: boolean }
      is_channel_member: { Args: { chan_id: string }; Returns: boolean }
      is_payment_card_bin: { Args: { p_digits: string }; Returns: boolean }
      is_within_office_hours: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      luhn_verify: { Args: { p_digits: string }; Returns: boolean }
      mark_temporary_access_used: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      mask_payment_card_numbers: { Args: { input: string }; Returns: string }
      restore_masked_card_numbers: {
        Args: { original: string; submitted: string }
        Returns: string
      }
      save_sales_raw_data: {
        Args: { p_sale_id: string; p_submitted: string }
        Returns: undefined
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      transition_sale_charge_request: {
        Args: { p_id: string; p_next: string; p_reason?: string }
        Returns: {
          agent_id: string
          charging_at: string | null
          created_at: string
          decided_at: string | null
          decline_reason: string | null
          id: string
          merchant_user_id: string | null
          remarks: string | null
          sale_id: string
          status: string
          updated_at: string
          viewed_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "sale_charge_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
